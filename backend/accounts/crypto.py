import base64

import nacl.bindings as sodium_bindings

from .models import normalize_email_address

SALT_BYTES = 16
MASTER_KEY_BYTES = 32
AUTH_SECRET_BYTES = 32
AUTH_SECRET_SUBKEY_ID = 2
KDF_CONTEXT = b'TASKAUTH'


def derive_auth_secret(email: str, password: str) -> str:
    """
    Derive the client `auth_secret` (Standard Base64 of 32 bytes) using the exact
    same libsodium primitives and parameters as `nuclearMushroom/src/crypto/authCrypto.ts`:
      1. `salt = BLAKE2b-128(email.strip().lower())`
      2. `master_key = Argon2id(password, salt, OPSLIMIT_INTERACTIVE, MEMLIMIT_INTERACTIVE)`
      3. `auth_secret = Base64_ORIGINAL(KDF(subkey_id=2, ctx="TASKAUTH", master_key))`
    """
    normalized_email = normalize_email_address(email)
    if not normalized_email:
        raise ValueError('Email is required for auth_secret derivation.')
    if not password:
        raise ValueError('Password is required for auth_secret derivation.')

    salt = sodium_bindings.crypto_generichash_blake2b_salt_personal(
        normalized_email.encode('utf-8'),
        digest_size=SALT_BYTES,
    )
    master_key = sodium_bindings.crypto_pwhash_alg(
        MASTER_KEY_BYTES,
        password.encode('utf-8'),
        salt,
        sodium_bindings.crypto_pwhash_argon2id_OPSLIMIT_INTERACTIVE,
        sodium_bindings.crypto_pwhash_argon2id_MEMLIMIT_INTERACTIVE,
        sodium_bindings.crypto_pwhash_ALG_ARGON2ID13,
    )
    # libsodium's crypto_kdf_derive_from_key is BLAKE2b with empty message,
    # key=master_key, salt=little-endian 16-byte subkey_id, personal=ctx padded to 16 bytes.
    auth_secret_bytes = sodium_bindings.crypto_generichash_blake2b_salt_personal(
        b'',
        digest_size=AUTH_SECRET_BYTES,
        key=master_key,
        salt=AUTH_SECRET_SUBKEY_ID.to_bytes(16, 'little'),
        person=KDF_CONTEXT.ljust(16, b'\x00'),
    )
    return base64.b64encode(auth_secret_bytes).decode('ascii')
