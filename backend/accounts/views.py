from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .audit import log_audit_event
from .models import AuditLog
from .serializers import (
    AuditedTokenRefreshSerializer,
    CurrentUserSerializer,
    LoginSerializer,
    LogoutSerializer,
    RegisterSerializer,
    UserPublicKeySerializer,
    UserSummarySerializer,
)
from .throttles import LoginRateThrottle, RefreshRateThrottle, RegisterRateThrottle

User = get_user_model()

# Lazily initialized valid Argon2id dummy hash so unknown-email login attempts
# spend the same Argon2id verification time as known accounts.
_DUMMY_ARGON2_HASH: str | None = None


def _get_dummy_argon2_hash() -> str:
    global _DUMMY_ARGON2_HASH
    if _DUMMY_ARGON2_HASH is None:
        _DUMMY_ARGON2_HASH = make_password('0' * 44)
    return _DUMMY_ARGON2_HASH


class RegisterView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (RegisterRateThrottle,)

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data

        with transaction.atomic():
            user = User.objects.create_user(
                email=validated['email'],
                username=validated['username'],
                password=validated['auth_secret'],
                public_key=validated['public_key'],
                encrypted_private_key=validated['encrypted_private_key'],
                private_key_nonce=validated['private_key_nonce'],
            )
            refresh = RefreshToken.for_user(user)
            log_audit_event(
                action=AuditLog.Action.REGISTER,
                request=request,
                actor=user,
                details={'email': user.email},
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
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (LoginRateThrottle,)

    def post(self, request):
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
                'public_key': user.public_key,
                'encrypted_private_key': user.encrypted_private_key,
                'private_key_nonce': user.private_key_nonce,
            },
            status=status.HTTP_200_OK,
        )


class RefreshView(APIView):
    authentication_classes = ()
    permission_classes = (AllowAny,)
    throttle_classes = (RefreshRateThrottle,)

    def get_authenticate_header(self, request):
        return f'{jwt_settings.AUTH_HEADER_TYPES[0]} realm="api"'

    def post(self, request):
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
    permission_classes = (IsAuthenticated,)

    def get(self, request, user_id: int):
        user = get_object_or_404(User, pk=user_id, is_active=True)
        return Response(
            UserPublicKeySerializer(user).data,
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """`GET /user/`: the profile of the user the access token belongs to."""

    permission_classes = (IsAuthenticated,)

    def get(self, request):
        return Response(CurrentUserSerializer(request.user).data, status=status.HTTP_200_OK)
