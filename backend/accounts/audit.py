import hashlib
import ipaddress
import json
from typing import Any

from django.db import transaction
from rest_framework.throttling import BaseThrottle

from .models import AuditLog

GENESIS_HASH = '0' * 64

_FORBIDDEN_DETAIL_KEYS = frozenset(
    {
        'password',
        'passwd',
        'auth_secret',
        'master_key',
        'backup_key',
        'private_key',
        'encrypted_private_key',
        'private_key_nonce',
        'access',
        'refresh',
        'token',
        'access_token',
        'refresh_token',
        'authorization',
        'secret',
        'jwt',
    }
)


class _ClientIPExtractor(BaseThrottle):
    """Reuses DRF's NUM_PROXIES-aware X-Forwarded-For extraction."""

    def allow_request(self, request, view):
        """Always permit the request; this helper is used solely for IP extraction."""
        return True


_ip_extractor = _ClientIPExtractor()


def _normalize_valid_ip(candidate: str | None) -> str | None:
    """Validate and return a canonical IPv4/IPv6 string, or None if malformed."""
    if not candidate:
        return None
    cleaned = candidate.strip()
    if not cleaned:
        return None
    try:
        return str(ipaddress.ip_address(cleaned))
    except ValueError:
        return None


def get_client_ip(request) -> str | None:
    """Extract client IP using DRF's Caddy-aware NUM_PROXIES logic, never raw REMOTE_ADDR alone."""
    if request is None:
        return None

    ident = _ip_extractor.get_ident(request)
    valid_ip = _normalize_valid_ip(ident)
    if valid_ip is not None:
        return valid_ip

    return _normalize_valid_ip(request.META.get('REMOTE_ADDR'))


def _assert_no_secret_keys(data: Any) -> None:
    """Recursively reject audit detail payloads containing forbidden secret field names."""
    if isinstance(data, dict):
        for key, value in data.items():
            if str(key).strip().lower() in _FORBIDDEN_DETAIL_KEYS:
                raise ValueError(f'Forbidden sensitive key in audit details: {key!r}')
            _assert_no_secret_keys(value)
    elif isinstance(data, (list, tuple)):
        for item in data:
            _assert_no_secret_keys(item)


def canonicalize_details(details: dict[str, Any] | None) -> str:
    """Serialize audit details to deterministic, sorted compact JSON for SHA-256 hashing."""
    return json.dumps(
        details or {},
        sort_keys=True,
        separators=(',', ':'),
        ensure_ascii=False,
    )


def compute_audit_entry_hash(entry: AuditLog) -> str:
    """Compute SHA-256 chain hash for an AuditLog row."""
    actor_id = '' if entry.actor_id is None else str(entry.actor_id)
    ip = '' if entry.ip is None else str(entry.ip)
    created_at_iso = entry.created_at.isoformat()
    canonical_details = canonicalize_details(entry.details)
    payload = (
        f'{entry.prev_hash}|{entry.id}|{actor_id}|'
        f'{entry.action}|{ip}|{created_at_iso}|{canonical_details}'
    )
    return hashlib.sha256(payload.encode('utf-8')).hexdigest()


def log_audit_event(
    *,
    action: str,
    request=None,
    actor=None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    """Append a tamper-evident SHA-256 chained AuditLog entry atomically."""
    safe_details = dict(details) if details else {}
    _assert_no_secret_keys(safe_details)
    ip = get_client_ip(request)

    with transaction.atomic():
        last_entry = AuditLog.objects.select_for_update().order_by('-id').first()
        prev_hash = (
            GENESIS_HASH
            if last_entry is None
            else compute_audit_entry_hash(last_entry)
        )
        return AuditLog.objects.create(
            actor=actor,
            action=action,
            ip=ip,
            details=safe_details,
            prev_hash=prev_hash,
        )


def verify_audit_chain() -> bool:
    """Verify the entire AuditLog SHA-256 hash chain from genesis to the latest entry."""
    entries = list(AuditLog.objects.order_by('id'))
    expected_prev_hash = GENESIS_HASH
    for entry in entries:
        if entry.prev_hash != expected_prev_hash:
            return False
        expected_prev_hash = compute_audit_entry_hash(entry)
    return True
