from django.core.management.base import BaseCommand, CommandError

from accounts.audit import verify_audit_chain
from accounts.models import AuditLog


class Command(BaseCommand):
    help = 'Verify the SHA-256 tamper-evident hash chain of all AuditLog entries.'

    def handle(self, *args, **options):
        """Run full SHA-256 chain verification over AuditLog and exit non-zero if tampered."""
        total = AuditLog.objects.count()
        if verify_audit_chain():
            self.stdout.write(
                self.style.SUCCESS(f'AuditLog chain VALID ({total} entries verified).')
            )
            return

        self.stderr.write(
            self.style.ERROR(f'AuditLog chain TAMPERED ({total} entries checked).')
        )
        raise CommandError('AuditLog hash chain verification failed (TAMPERED).')
