from django.contrib.auth import get_user_model
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .models import normalize_email_address
from .validators import (
    AUTH_SECRET_BYTES,
    ENCRYPTED_PRIVATE_KEY_BYTES,
    PRIVATE_KEY_NONCE_BYTES,
    PUBLIC_KEY_BYTES,
    validate_standard_base64_bytes,
)

User = get_user_model()


class UserSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'email', 'username', 'public_key')
        read_only_fields = fields


class CurrentUserSerializer(serializers.ModelSerializer):
    """
    The signed-in user's own profile (`GET /user/`). No key backup or secrets.
    `team` is the id of the team new tasks go to, or null.
    """

    team = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'public_key', 'role', 'image_url', 'team')
        read_only_fields = fields

    def get_team(self, user) -> int | None:
        from api.models import Team  # api depends on accounts, not the other way round

        team = Team.of_user(user)
        return team.id if team else None


class UserPublicKeySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('id', 'username', 'public_key')
        read_only_fields = fields


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    username = serializers.CharField(min_length=2, max_length=150)
    auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)
    public_key = serializers.CharField(trim_whitespace=False)
    encrypted_private_key = serializers.CharField(trim_whitespace=False)
    private_key_nonce = serializers.CharField(trim_whitespace=False)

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


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    auth_secret = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, value: str) -> str:
        return normalize_email_address(value)

    def validate_auth_secret(self, value: str) -> str:
        return validate_standard_base64_bytes(value, AUTH_SECRET_BYTES, 'auth_secret')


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
