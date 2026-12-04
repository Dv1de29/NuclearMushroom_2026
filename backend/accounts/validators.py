import base64
import binascii
import re

from rest_framework import serializers

# Strict RFC 4648 Standard Base64 (no URL-safe '-' / '_', no whitespace, canonical padding).
_STANDARD_BASE64_RE = re.compile(r'^[A-Za-z0-9+/]+={0,2}$')

AUTH_SECRET_BYTES = 32
PUBLIC_KEY_BYTES = 32
PRIVATE_KEY_NONCE_BYTES = 24
ENCRYPTED_PRIVATE_KEY_BYTES = 48


def validate_standard_base64_bytes(
    value: str,
    expected_length: int,
    field_name: str,
) -> str:
    """Validate strict RFC 4648 Standard Base64 encoding and exact decoded byte length."""
    if not isinstance(value, str) or not value:
        raise serializers.ValidationError(f'{field_name} must be a non-empty Base64 string.')

    if len(value) % 4 != 0 or not _STANDARD_BASE64_RE.fullmatch(value):
        raise serializers.ValidationError(
            f'{field_name} must be valid Standard Base64 (RFC 4648) with padding.'
        )

    try:
        decoded = base64.b64decode(value.encode('ascii'), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise serializers.ValidationError(
            f'{field_name} is not valid Standard Base64.'
        ) from exc

    # Reject non-canonical trailing pad bits.
    if base64.b64encode(decoded).decode('ascii') != value:
        raise serializers.ValidationError(
            f'{field_name} is not canonical Standard Base64.'
        )

    if len(decoded) != expected_length:
        raise serializers.ValidationError(
            f'{field_name} must decode to exactly {expected_length} bytes (got {len(decoded)}).'
        )

    return value
