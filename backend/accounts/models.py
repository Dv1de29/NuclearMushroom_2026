from django.conf import settings
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.db.models import Q


def normalize_email_address(email: str) -> str:
    """Normalize email identically to the mobile client (trim + full lowercase)."""
    return email.strip().lower()


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email: str, username: str, password: str | None, **extra_fields):
        """Normalize email/username, hash the derived auth secret (if any), and persist the user."""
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
        """Create a regular non-staff user account."""
        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        return self._create_user(email, username, password, **extra_fields)

    def create_superuser(self, email: str, username: str, password: str | None = None, **extra_fields):
        """Create a privileged Django superuser with the Admin application role."""
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('role', User.Role.ADMIN)

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self._create_user(email, username, password, **extra_fields)


class User(AbstractUser):
    """Custom user supporting RBAC, rank-based delegation, deferred zero-knowledge E2EE, and Phase 2 agents."""

    class Role(models.TextChoices):
        ADMIN = 'admin', 'Admin'
        USER = 'user', 'User'

    email = models.EmailField(unique=True)

    # Strict RBAC role: management-only "admin" or task-working "user".
    role = models.CharField(
        max_length=16,
        choices=Role.choices,
        default=Role.USER,
    )
    # Seniority rank >= 1 (lower number = higher seniority; delegation requires assignee.rank > delegator.rank).
    rank = models.PositiveIntegerField(default=1)
    # True for admin-provisioned shell accounts until the user sets their permanent password & E2EE keys.
    must_change_password = models.BooleanField(default=False)

    # Standard Base64 (RFC 4648) encoded E2EE key material (no kdf_salt column by design).
    # Either all three are NULL (pending first-login setup) or all three are populated.
    public_key = models.TextField(null=True, blank=True, default=None)
    encrypted_private_key = models.TextField(null=True, blank=True, default=None)
    private_key_nonce = models.TextField(null=True, blank=True, default=None)

    # Optional avatar URL shown in the app.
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

    class Meta(AbstractUser.Meta):
        constraints = [
            models.CheckConstraint(
                condition=Q(rank__gte=1),
                name='user_rank_gte_1',
            ),
            models.CheckConstraint(
                condition=(
                    (
                        Q(public_key__isnull=True)
                        & Q(encrypted_private_key__isnull=True)
                        & Q(private_key_nonce__isnull=True)
                    )
                    | (
                        Q(public_key__isnull=False)
                        & Q(encrypted_private_key__isnull=False)
                        & Q(private_key_nonce__isnull=False)
                    )
                ),
                name='user_e2ee_keys_all_or_none',
            ),
        ]

    @property
    def has_e2ee_keys(self) -> bool:
        """Return True when all three E2EE key backup fields are populated."""
        return bool(
            self.public_key and self.encrypted_private_key and self.private_key_nonce
        )

    @property
    def is_activated(self) -> bool:
        """Return True for active human accounts that finished first-login E2EE setup."""
        return bool(
            self.is_active
            and not self.is_agent
            and not self.must_change_password
            and self.has_e2ee_keys
        )

    def save(self, *args, **kwargs):
        """Enforce normalized email and NULL-only empty E2EE key fields before saving."""
        if self.email:
            self.email = normalize_email_address(self.email)
        # Normalize empty strings to NULL so DB all-or-none CheckConstraint holds strictly.
        if self.public_key == '':
            self.public_key = None
        if self.encrypted_private_key == '':
            self.encrypted_private_key = None
        if self.private_key_nonce == '':
            self.private_key_nonce = None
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
        USER_PROVISIONED = 'USER_PROVISIONED', 'User Provisioned'
        USER_UPDATED = 'USER_UPDATED', 'User Updated'
        PASSWORD_CHANGED = 'PASSWORD_CHANGED', 'Password Changed'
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
