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

# Task & TaskKey E2EE contract lengths matching `api.models.Task` and `api.models.TaskKey`.
TASK_NONCE_BYTES = 24
TASK_CIPHERTEXT_MIN_BYTES = 16  # Poly1305 authentication tag minimum
WRAPPED_TASK_KEY_BYTES = 48  # 32B task key + 16B crypto_box Poly1305 tag
WRAPPED_TASK_KEY_NONCE_BYTES = 24


def _decode_canonical_standard_base64(value: str, field_name: str) -> bytes:
    """Decode strict canonical RFC 4648 Standard Base64 or raise ValidationError."""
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

    return decoded


def validate_standard_base64_bytes(
    value: str,
    expected_length: int,
    field_name: str,
) -> str:
    """Validate strict RFC 4648 Standard Base64 encoding and exact decoded byte length."""
    decoded = _decode_canonical_standard_base64(value, field_name)
    if len(decoded) != expected_length:
        raise serializers.ValidationError(
            f'{field_name} must decode to exactly {expected_length} bytes (got {len(decoded)}).'
        )

    return value


def validate_standard_base64_min_bytes(
    value: str,
    min_length: int,
    field_name: str,
) -> str:
    """Validate strict RFC 4648 Standard Base64 encoding with a minimum decoded byte length."""
    decoded = _decode_canonical_standard_base64(value, field_name)
    if len(decoded) < min_length:
        raise serializers.ValidationError(
            f'{field_name} must decode to at least {min_length} bytes (got {len(decoded)}).'
        )

    return value


def validate_task_nonce(value: str) -> str:
    """Validate a 24-byte Standard Base64 XChaCha20-Poly1305 task content nonce."""
    return validate_standard_base64_bytes(value, TASK_NONCE_BYTES, 'nonce')


def validate_task_ciphertext(value: str) -> str:
    """Validate Standard Base64 task ciphertext containing at least a 16-byte Poly1305 tag."""
    return validate_standard_base64_min_bytes(
        value, TASK_CIPHERTEXT_MIN_BYTES, 'ciphertext'
    )


def validate_wrapped_task_key(value: str) -> str:
    """Validate a 48-byte Standard Base64 crypto_box-wrapped 256-bit task key."""
    return validate_standard_base64_bytes(
        value, WRAPPED_TASK_KEY_BYTES, 'encrypted_key'
    )


def validate_wrapped_task_key_nonce(value: str) -> str:
    """Validate a 24-byte Standard Base64 crypto_box nonce for a wrapped task key."""
    return validate_standard_base64_bytes(
        value, WRAPPED_TASK_KEY_NONCE_BYTES, 'key_nonce'
    )
