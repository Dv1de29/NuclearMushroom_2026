import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from rest_framework import serializers as drf_serializers

from accounts.audit import log_audit_event
from accounts.crypto import derive_auth_secret
from accounts.models import AuditLog, User as AccountsUser, normalize_email_address
from accounts.validators import AUTH_SECRET_BYTES, validate_standard_base64_bytes

User = get_user_model()


class Command(BaseCommand):
    help = (
        'Bootstrap the initial Admin account (unactivated shell: must_change_password=True, '
        'E2EE keys NULL). Idempotent if the normalized email already exists.'
    )

    def add_arguments(self, parser):
        """Register CLI options for bootstrapping an initial Admin account."""
        parser.add_argument(
            '--email',
            default=os.environ.get('SEED_ADMIN_EMAIL', ''),
            help='Admin email address (or set SEED_ADMIN_EMAIL).',
        )
        parser.add_argument(
            '--username',
            default=os.environ.get('SEED_ADMIN_USERNAME', ''),
            help='Admin username (or set SEED_ADMIN_USERNAME).',
        )
        parser.add_argument(
            '--password',
            default=os.environ.get('SEED_ADMIN_PASSWORD', ''),
            help='Temporary plaintext password; derived into auth_secret with libsodium.',
        )
        parser.add_argument(
            '--auth-secret',
            dest='auth_secret',
            default=os.environ.get('SEED_ADMIN_AUTH_SECRET', ''),
            help='Pre-derived 32-byte Standard Base64 auth_secret (alternative to --password).',
        )

    def handle(self, *args, **options):
        """Idempotently create an unactivated Admin shell account using libsodium key derivation."""
        raw_email = (options.get('email') or '').strip()
        username = (options.get('username') or '').strip()
        password = options.get('password') or ''
        auth_secret = (options.get('auth_secret') or '').strip()

        if not raw_email:
            raise CommandError('Provide --email or set SEED_ADMIN_EMAIL.')
        if not username or len(username) < 2:
            raise CommandError('Provide --username (min 2 chars) or set SEED_ADMIN_USERNAME.')
        if bool(password) == bool(auth_secret):
            raise CommandError(
                'Provide exactly one of --password (SEED_ADMIN_PASSWORD) '
                'or --auth-secret (SEED_ADMIN_AUTH_SECRET).'
            )

        normalized_email = normalize_email_address(raw_email)
        existing = User.objects.filter(email=normalized_email).first()
        if existing is not None:
            self.stdout.write(
                f'Admin account "{normalized_email}" already exists (id={existing.id}). Nothing to do.'
            )
            return

        if User.objects.filter(username=username).exists():
            raise CommandError(f'Username "{username}" is already taken.')

        if password:
            derived_secret = derive_auth_secret(normalized_email, password)
        else:
            try:
                derived_secret = validate_standard_base64_bytes(
                    auth_secret, AUTH_SECRET_BYTES, 'auth_secret'
                )
            except drf_serializers.ValidationError as exc:
                raise CommandError(f'Invalid --auth-secret: {exc.detail}') from exc

        with transaction.atomic():
            admin_user = User.objects.create_user(
                email=normalized_email,
                username=username,
                password=derived_secret,
                role=AccountsUser.Role.ADMIN,
                rank=1,
                must_change_password=True,
                public_key=None,
                encrypted_private_key=None,
                private_key_nonce=None,
            )
            log_audit_event(
                action=AuditLog.Action.USER_PROVISIONED,
                actor=None,
                details={
                    'provisioned_user_id': admin_user.id,
                    'email': admin_user.email,
                    'role': admin_user.role,
                    'rank': admin_user.rank,
                    'source': 'seed_admin',
                },
            )

        self.stdout.write(
            self.style.SUCCESS(
                f'Seeded unactivated Admin "{admin_user.email}" (id={admin_user.id}, rank=1). '
                'Log in from the app to complete first-login password setup and E2EE key generation.'
            )
        )
