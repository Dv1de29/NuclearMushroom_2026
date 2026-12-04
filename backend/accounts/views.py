from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import RefreshToken

from .audit import log_audit_event
from .models import AuditLog, User as AccountsUser
from .permissions import IsActivatedUser, IsAdminRole
from .serializers import (
    AdminCreateUserSerializer,
    AdminUpdateUserSerializer,
    AdminUserSerializer,
    AuditedTokenRefreshSerializer,
    ChangePasswordSerializer,
    CompleteSetupSerializer,
    CurrentUserSerializer,
    LoginSerializer,
    LogoutSerializer,
    UserPublicKeySerializer,
    UserSummarySerializer,
)
from .throttles import (
    LoginRateThrottle,
    PasswordChangeRateThrottle,
    RefreshRateThrottle,
)

User = get_user_model()

# Lazily initialized valid Argon2id dummy hash so unknown-email login attempts
# spend the same Argon2id verification time as known accounts.
_DUMMY_ARGON2_HASH: str | None = None


def _get_dummy_argon2_hash() -> str:
    """Return a cached dummy Argon2id hash used for constant-time unknown-email login checks."""
    global _DUMMY_ARGON2_HASH
    if _DUMMY_ARGON2_HASH is None:
        _DUMMY_ARGON2_HASH = make_password('0' * 44)
    return _DUMMY_ARGON2_HASH


def _blacklist_all_user_refresh_tokens(user) -> None:
    """Revoke every outstanding refresh token for `user` (e.g. on password change)."""
    for outstanding in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=outstanding)


class LoginView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (LoginRateThrottle,)

    def post(self, request):
        """Authenticate a human user with client-derived auth_secret and issue JWTs + key backup."""
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        normalized_email = serializer.validated_data['email']
        auth_secret = serializer.validated_data['auth_secret']

        user = User.objects.filter(email=normalized_email).first()
        if user is None:
            # Constant-time mitigation against account enumeration timing attacks.
            check_password(auth_secret, _get_dummy_argon2_hash())
            is_valid = False
        else:
            password_ok = user.check_password(auth_secret)
            # Explicitly reject inactive users and Phase 2 AI agent accounts.
            is_valid = bool(password_ok and user.is_active and not user.is_agent)

        if not is_valid:
            log_audit_event(
                action=AuditLog.Action.LOGIN_FAILED,
                request=request,
                actor=user,
                details={'email': normalized_email},
            )
            return Response(
                {'detail': 'Invalid credentials.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        refresh = RefreshToken.for_user(user)
        log_audit_event(
            action=AuditLog.Action.LOGIN_SUCCESS,
            request=request,
            actor=user,
            details={'email': user.email},
        )

        return Response(
            {
                'access': str(refresh.access_token),
                'refresh': str(refresh),
                'user': UserSummarySerializer(user).data,
                'public_key': None if user.must_change_password else user.public_key,
                'encrypted_private_key': (
                    None if user.must_change_password else user.encrypted_private_key
                ),
                'private_key_nonce': (
                    None if user.must_change_password else user.private_key_nonce
                ),
            },
            status=status.HTTP_200_OK,
        )


class CompleteSetupView(APIView):
    """
    `POST /auth/complete-setup`: mandatory first-login activation for an
    admin-provisioned shell account. Sets the user's permanent password and
    device-generated X25519 E2EE key backup, revoking all prior refresh tokens.
    """

    permission_classes = (IsAuthenticated,)
    throttle_classes = (PasswordChangeRateThrottle,)

    def post(self, request):
        """Complete mandatory first-login password setup and persist device-generated E2EE keys."""
        user = request.user
        if not user.must_change_password:
            return Response(
                {'detail': 'Account setup is already completed.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = CompleteSetupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data

        if not user.check_password(validated['current_auth_secret']):
            return Response(
                {'current_auth_secret': ['Current temporary password is incorrect.']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user.set_password(validated['new_auth_secret'])
            user.public_key = validated['public_key']
            user.encrypted_private_key = validated['encrypted_private_key']
            user.private_key_nonce = validated['private_key_nonce']
            user.must_change_password = False
            user.save(
                update_fields=[
                    'password',
                    'public_key',
                    'encrypted_private_key',
                    'private_key_nonce',
                    'must_change_password',
                ]
            )
            _blacklist_all_user_refresh_tokens(user)
            refresh = RefreshToken.for_user(user)
            log_audit_event(
                action=AuditLog.Action.PASSWORD_CHANGED,
                request=request,
                actor=user,
                details={'source': 'complete_setup'},
            )
            log_audit_event(
                action=AuditLog.Action.KEY_SET,
                request=request,
                actor=user,
                details={'key_algorithm': 'x25519'},
            )

        return Response(
            {
                'access': str(refresh.access_token),
                'refresh': str(refresh),
                'user': UserSummarySerializer(user).data,
            },
            status=status.HTTP_200_OK,
        )


class ChangePasswordView(APIView):
    """
    `POST /auth/change-password`: post-activation password change.
    Re-encrypts the existing private key backup under the new `backup_key`
    without rotating `public_key`, and revokes all prior refresh tokens.
    """

    permission_classes = (IsActivatedUser,)
    throttle_classes = (PasswordChangeRateThrottle,)

    def post(self, request):
        """Rotate password and re-encrypted private key backup without changing the X25519 key pair."""
        user = request.user
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data

        if not user.check_password(validated['current_auth_secret']):
            return Response(
                {'current_auth_secret': ['Current password is incorrect.']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user.set_password(validated['new_auth_secret'])
            user.encrypted_private_key = validated['encrypted_private_key']
            user.private_key_nonce = validated['private_key_nonce']
            user.save(
                update_fields=[
                    'password',
                    'encrypted_private_key',
                    'private_key_nonce',
                ]
            )
            _blacklist_all_user_refresh_tokens(user)
            refresh = RefreshToken.for_user(user)
            log_audit_event(
                action=AuditLog.Action.PASSWORD_CHANGED,
                request=request,
                actor=user,
                details={'source': 'profile'},
            )

        return Response(
            {
                'access': str(refresh.access_token),
                'refresh': str(refresh),
            },
            status=status.HTTP_200_OK,
        )


class RefreshView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (RefreshRateThrottle,)

    def get_authenticate_header(self, request):
        """Return the WWW-Authenticate Bearer challenge header for invalid refresh tokens."""
        return f'{jwt_settings.AUTH_HEADER_TYPES[0]} realm="api"'

    def post(self, request):
        """Rotate a valid refresh token, blacklist the previous token, and log TOKEN_REFRESH."""
        serializer = AuditedTokenRefreshSerializer(data=request.data)
        try:
            with transaction.atomic():
                serializer.is_valid(raise_exception=True)
                data = serializer.validated_data
                actor = serializer.actor
                log_audit_event(
                    action=AuditLog.Action.TOKEN_REFRESH,
                    request=request,
                    actor=actor,
                )
        except TokenError as exc:
            raise InvalidToken(exc.args[0]) from exc

        return Response(
            {
                'access': data['access'],
                'refresh': data['refresh'],
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        """Verify ownership of the submitted refresh token, blacklist it, and record LOGOUT."""
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_refresh = serializer.validated_data['refresh']

        try:
            token = RefreshToken(raw_refresh)
        except TokenError:
            return Response(
                {'detail': 'Invalid or expired refresh token.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        token_user_id = token.get(jwt_settings.USER_ID_CLAIM)
        if str(token_user_id) != str(request.user.pk):
            raise PermissionDenied(
                'Refresh token does not belong to the authenticated user.'
            )

        try:
            token.blacklist()
        except TokenError:
            return Response(
                {'detail': 'Refresh token could not be revoked.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        log_audit_event(
            action=AuditLog.Action.LOGOUT,
            request=request,
            actor=request.user,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class UserPublicKeyView(APIView):
    permission_classes = (IsActivatedUser,)

    def get(self, request, user_id: int):
        """Return an activated user's X25519 public key (409 Conflict if pending E2EE setup)."""
        user = get_object_or_404(User, pk=user_id, is_active=True, is_agent=False)
        if user.must_change_password or not user.public_key:
            return Response(
                {'detail': 'Target user has not completed E2EE account setup yet.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(
            UserPublicKeySerializer(user).data,
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """`GET /user/`: the profile of the user the access token belongs to."""

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        """Return the authenticated caller's non-sensitive profile, rank, role, and team."""
        return Response(
            CurrentUserSerializer(request.user).data,
            status=status.HTTP_200_OK,
        )


def _admin_users_queryset():
    """Return human users with prefetched single-team memberships ordered by role, rank, and username."""
    from api.models import TeamMembership

    return (
        User.objects.filter(is_agent=False)
        .prefetch_related(
            Prefetch(
                'team_memberships',
                queryset=TeamMembership.objects.select_related('team').order_by('joined_at', 'id'),
            )
        )
        .order_by('role', 'rank', 'username')
    )


class AdminUserListCreateView(APIView):
    """
    `GET /admin/users/`: list all human accounts.
    `POST /admin/users/`: provision a shell account (`must_change_password=True`,
    E2EE key columns NULL) so the user generates their own keys on first login.
    """

    permission_classes = (IsAdminRole,)

    def get(self, request):
        """List all human accounts for the Admin Accounts management screen."""
        users = _admin_users_queryset()
        return Response(AdminUserSerializer(users, many=True).data)

    def post(self, request):
        """Provision a new unactivated shell account using an Admin-derived temporary auth_secret."""
        from api.models import TeamMembership

        serializer = AdminCreateUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data
        team = validated['team_id']

        with transaction.atomic():
            user = User.objects.create_user(
                email=validated['email'],
                username=validated['username'],
                password=validated['auth_secret'],
                role=validated['role'],
                rank=validated['rank'],
                must_change_password=True,
                public_key=None,
                encrypted_private_key=None,
                private_key_nonce=None,
            )
            if team is not None:
                TeamMembership.objects.create(user=user, team=team)
            log_audit_event(
                action=AuditLog.Action.USER_PROVISIONED,
                request=request,
                actor=request.user,
                details={
                    'provisioned_user_id': user.id,
                    'email': user.email,
                    'role': user.role,
                    'rank': user.rank,
                    'team_id': team.id if team else None,
                },
            )

        refreshed = _admin_users_queryset().get(pk=user.pk)
        return Response(
            AdminUserSerializer(refreshed).data,
            status=status.HTTP_201_CREATED,
        )


class AdminUserDetailView(APIView):
    """
    `PATCH /admin/users/<id>/`: update `rank` (>= 1), `role`, and/or single `team_id`.
    Blocks self-demotion and demoting the last remaining active admin.
    """

    permission_classes = (IsAdminRole,)

    def patch(self, request, user_id: int):
        """Update a user's rank, role, or single team assignment with self/last-admin safeguards."""
        from api.models import TeamMembership

        target = get_object_or_404(User, pk=user_id, is_agent=False)
        serializer = AdminUpdateUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data

        new_role = validated.get('role')
        if new_role is not None and new_role != target.role:
            if target.pk == request.user.pk and new_role != AccountsUser.Role.ADMIN:
                raise ValidationError({'role': 'You cannot demote your own admin account.'})
            if (
                target.role == AccountsUser.Role.ADMIN
                and new_role != AccountsUser.Role.ADMIN
                and not User.objects.filter(
                    role=AccountsUser.Role.ADMIN,
                    is_active=True,
                    is_agent=False,
                )
                .exclude(pk=target.pk)
                .exists()
            ):
                raise ValidationError(
                    {'role': 'Cannot demote the last remaining active admin.'}
                )

        changed_details: dict = {'target_user_id': target.id}
        update_fields: list[str] = []

        with transaction.atomic():
            if 'rank' in validated and validated['rank'] != target.rank:
                target.rank = validated['rank']
                update_fields.append('rank')
                changed_details['rank'] = target.rank
            if new_role is not None and new_role != target.role:
                target.role = new_role
                update_fields.append('role')
                changed_details['role'] = target.role
            if update_fields:
                target.save(update_fields=update_fields)

            if 'team_id' in validated:
                new_team = validated['team_id']
                if new_team is None:
                    TeamMembership.objects.filter(user=target).delete()
                    changed_details['team_id'] = None
                else:
                    existing = TeamMembership.objects.filter(user=target).first()
                    if existing is None:
                        TeamMembership.objects.create(user=target, team=new_team)
                    elif existing.team_id != new_team.id:
                        existing.team = new_team
                        existing.save(update_fields=['team'])
                    changed_details['team_id'] = new_team.id

            log_audit_event(
                action=AuditLog.Action.USER_UPDATED,
                request=request,
                actor=request.user,
                details=changed_details,
            )

        refreshed = _admin_users_queryset().get(pk=target.pk)
        return Response(
            AdminUserSerializer(refreshed).data,
            status=status.HTTP_200_OK,
        )
