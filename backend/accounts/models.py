from django.conf import settings
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models


def normalize_email_address(email: str) -> str:
    """Normalize email identically to the mobile client (trim + full lowercase)."""
    return email.strip().lower()


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email: str, username: str, password: str | None, **extra_fields):
        if not email:
            raise ValueError('The email field must be set.')
        if not username:
            raise ValueError('The username field must be set.')

        normalized_email = normalize_email_address(email)
        user = self.model(
            email=normalized_email,
            username=username.strip(),
            **extra_fields,
        )
        if password is not None:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_user(self, email: str, username: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        return self._create_user(email, username, password, **extra_fields)

    def create_superuser(self, email: str, username: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self._create_user(email, username, password, **extra_fields)


class User(AbstractUser):
    """Custom user supporting zero-knowledge E2EE key backup and Phase 2 agent fields."""

    email = models.EmailField(unique=True)

    # Standard Base64 (RFC 4648) encoded E2EE key material (no kdf_salt column by design).
    public_key = models.TextField(blank=True, default='')
    encrypted_private_key = models.TextField(blank=True, default='')
    private_key_nonce = models.TextField(blank=True, default='')

    # Profile shown in the app (`GET /user/`). Both optional; empty until set.
    role = models.CharField(max_length=100, blank=True, default='')
    image_url = models.URLField(max_length=500, blank=True, default='')

    # Phase 2 AI-agent fields (inactive in Phase 1).
    is_agent = models.BooleanField(default=False)
    owner = models.ForeignKey(
        'self',
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name='agents',
    )
    expires_at = models.DateTimeField(null=True, blank=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']

    objects = UserManager()

    def save(self, *args, **kwargs):
        if self.email:
            self.email = normalize_email_address(self.email)
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return self.email


class AuditLog(models.Model):
    """Append-only, SHA-256 hash-chained server audit log."""

    class Action(models.TextChoices):
        REGISTER = 'REGISTER', 'Register'
        LOGIN_SUCCESS = 'LOGIN_SUCCESS', 'Login Success'
        LOGIN_FAILED = 'LOGIN_FAILED', 'Login Failed'
        TOKEN_REFRESH = 'TOKEN_REFRESH', 'Token Refresh'
        LOGOUT = 'LOGOUT', 'Logout'
        KEY_SET = 'KEY_SET', 'Key Set'
        ACCESS_DENIED = 'ACCESS_DENIED', 'Access Denied'
        TEAM_CREATED = 'TEAM_CREATED', 'Team Created'
        TEAM_MEMBER_ADDED = 'TEAM_MEMBER_ADDED', 'Team Member Added'
        TASK_DELEGATED = 'TASK_DELEGATED', 'Task Delegated'
        DEVICE_REGISTERED = 'DEVICE_REGISTERED', 'Device Registered'
        DEVICE_REMOVED = 'DEVICE_REMOVED', 'Device Removed'

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name='audit_logs',
    )
    action = models.CharField(max_length=32, choices=Action.choices)
    ip = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    details = models.JSONField(default=dict, blank=True)
    prev_hash = models.CharField(max_length=64)

    class Meta:
        ordering = ['id']
        indexes = [
            models.Index(fields=['action', 'created_at']),
            models.Index(fields=['actor', 'created_at']),
        ]

    def __str__(self) -> str:
        return f'{self.id}:{self.action}:{self.actor_id}'
