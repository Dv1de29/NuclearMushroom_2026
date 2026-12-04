from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User as AccountsUser, normalize_email_address
from .validators import (
    AUTH_SECRET_BYTES,
    ENCRYPTED_PRIVATE_KEY_BYTES,
    PRIVATE_KEY_NONCE_BYTES,
    PUBLIC_KEY_BYTES,
    validate_standard_base64_bytes,
)

User = get_user_model()


def _serialize_user_team(user) -> dict | None:
    from api.models import Team

    # Use prefetched memberships when present to avoid N+1 queries.
    prefetched = getattr(user, '_prefetched_objects_cache', None)
    if prefetched and 'team_memberships' in prefetched:
        memberships = list(prefetched['team_memberships'])
        if not memberships:
            return None
        team = memberships[0].team
        return {'id': team.id, 'name': team.name}

    team = Team.of_user(user)
    return {'id': team.id, 'name': team.name} if team else None


class UserSummarySerializer(serializers.ModelSerializer):
    team = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'email',
            'username',
            'role',
            'rank',
            'team',
            'must_change_password',
            'public_key',
        )
        read_only_fields = fields

    def get_team(self, user) -> dict | None:
        return _serialize_user_team(user)


class CurrentUserSerializer(serializers.ModelSerializer):
    """The signed-in user's own profile (`GET /user/`). No key backup or secrets."""

    team = serializers.SerializerMethodField()
    team_id = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id',
            'username',
            'email',
            'public_key',
            'role',
            'rank',
            'must_change_password',
            'image_url',
            'team',
            'team_id',
        )
        read_only_fields = fields

    def get_team(self, user) -> dict | None:
        return _serialize_user_team(user)

    def get_team_id(self, user) -> int | None:
        team = _serialize_user_team(user)
        return team['id'] if team else None


class UserPublicKeySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'username', 'public_key', 'rank', 'role')
        read_only_fields = fields


class AdminUserSerializer(serializers.ModelSerializer):
    team = serializers.SerializerMethodField()
    has_e2ee_keys = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = (
            'id',
            'email',
            'username',
            'role',
            'rank',
            'team',
            'must_change_password',
            'has_e2ee_keys',
        )
        read_only_fields = fields

    def get_team(self, user) -> dict | None:
        return _serialize_user_team(user)


class AdminCreateUserSerializer(serializers.Serializer):
    email = serializers.EmailField()
    username = serializers.CharField(min_length=2, max_length=150)
    auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)
    role = serializers.ChoiceField(
        choices=AccountsUser.Role.choices,
        default=AccountsUser.Role.USER,
    )
    rank = serializers.IntegerField(min_value=1, default=1)
    team_id = serializers.IntegerField(required=False, allow_null=True, default=None)

    def validate_email(self, value: str) -> str:
        normalized = normalize_email_address(value)
        if User.objects.filter(email=normalized).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return normalized

    def validate_username(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError('Username must be at least 2 characters.')
        if User.objects.filter(username=cleaned).exists():
            raise serializers.ValidationError('A user with this username already exists.')
        return cleaned

    def validate_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(value, AUTH_SECRET_BYTES, 'auth_secret')

    def validate_team_id(self, value: int | None):
        if value is None:
            return None
        from api.models import Team

        team = Team.objects.filter(pk=value).first()
        if team is None:
            raise serializers.ValidationError('Team does not exist.')
        return team


class AdminUpdateUserSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=AccountsUser.Role.choices, required=False)
    rank = serializers.IntegerField(min_value=1, required=False)
    team_id = serializers.IntegerField(required=False, allow_null=True)

    def validate_team_id(self, value: int | None):
        if value is None:
            return None
        from api.models import Team

        team = Team.objects.filter(pk=value).first()
        if team is None:
            raise serializers.ValidationError('Team does not exist.')
        return team

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError('Provide at least one field to update.')
        return attrs


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        return normalize_email_address(value)

    def validate_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(value, AUTH_SECRET_BYTES, 'auth_secret')


class CompleteSetupSerializer(serializers.Serializer):
    current_auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)
    new_auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)
    public_key = serializers.CharField(trim_whitespace=False)
    encrypted_private_key = serializers.CharField(trim_whitespace=False)
    private_key_nonce = serializers.CharField(trim_whitespace=False)

    def validate_current_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value, AUTH_SECRET_BYTES, 'current_auth_secret'
        )

    def validate_new_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value, AUTH_SECRET_BYTES, 'new_auth_secret'
        )

    def validate_public_key(self, value: str) -> str:
        return validate_standard_base64_bytes(value, PUBLIC_KEY_BYTES, 'public_key')

    def validate_encrypted_private_key(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value,
            ENCRYPTED_PRIVATE_KEY_BYTES,
            'encrypted_private_key',
        )

    def validate_private_key_nonce(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value,
            PRIVATE_KEY_NONCE_BYTES,
            'private_key_nonce',
        )

    def validate(self, attrs):
        if attrs['new_auth_secret'] == attrs['current_auth_secret']:
            raise serializers.ValidationError(
                {'new_auth_secret': 'New password must be different from the current password.'}
            )
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    current_auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)
    new_auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)
    encrypted_private_key = serializers.CharField(trim_whitespace=False)
    private_key_nonce = serializers.CharField(trim_whitespace=False)

    def validate_current_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value, AUTH_SECRET_BYTES, 'current_auth_secret'
        )

    def validate_new_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value, AUTH_SECRET_BYTES, 'new_auth_secret'
        )

    def validate_encrypted_private_key(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value,
            ENCRYPTED_PRIVATE_KEY_BYTES,
            'encrypted_private_key',
        )

    def validate_private_key_nonce(self, value: str) -> str:
        return validate_standard_base64_bytes(
            value,
            PRIVATE_KEY_NONCE_BYTES,
            'private_key_nonce',
        )

    def validate(self, attrs):
        if attrs['new_auth_secret'] == attrs['current_auth_secret']:
            raise serializers.ValidationError(
                {'new_auth_secret': 'New password must be different from the current password.'}
            )
        return attrs


class AuditedTokenRefreshSerializer(TokenRefreshSerializer):
    """Rotates & blacklists refresh tokens and resolves the active human actor."""

    def validate(self, attrs):
        data = super().validate(attrs)
        issued_refresh = RefreshToken(data['refresh'])
        user_id = issued_refresh.get(jwt_settings.USER_ID_CLAIM)
        user = User.objects.filter(pk=user_id, is_active=True, is_agent=False).first()
        if user is None:
            raise InvalidToken('Token user is inactive or invalid.')
        self.actor = user
        return data


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField(trim_whitespace=True)
