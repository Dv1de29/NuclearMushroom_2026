import sodium from 'react-native-libsodium';

/** Exact cryptographic contract constants shared with the Django backend. */
export const CRYPTO_CONTRACT = {
  SALT_BYTES: 16,
  MASTER_KEY_BYTES: 32,
  BACKUP_KEY_BYTES: 32,
  AUTH_SECRET_BYTES: 32,
  PUBLIC_KEY_BYTES: 32,
  PRIVATE_KEY_BYTES: 32,
  PRIVATE_KEY_NONCE_BYTES: 24,
  ENCRYPTED_PRIVATE_KEY_BYTES: 48,
  KDF_CONTEXT: 'TASKAUTH',
  BACKUP_SUBKEY_ID: 1,
  AUTH_SECRET_SUBKEY_ID: 2,
} as const;

export interface DerivedAuthKeys {
  normalizedEmail: string;
  /** 32-byte key derived via KDF subkey 1. MUST NEVER leave the device. */
  backupKey: Uint8Array;
  /** Standard Base64 (RFC 4648) encoding of 32-byte KDF subkey 2 sent to Django. */
  authSecret: string;
}

export interface GeneratedEncryptedKeyPair {
  /** Standard Base64 (RFC 4648) X25519 public key (32 bytes decoded). */
  publicKey: string;
  /** Standard Base64 (RFC 4648) X25519 private key (32 bytes decoded). Store ONLY in expo-secure-store. */
  privateKey: string;
  /** Standard Base64 (RFC 4648) XChaCha20-Poly1305 ciphertext + 16B tag (48 bytes decoded). */
  encryptedPrivateKey: string;
  /** Standard Base64 (RFC 4648) random 24-byte nonce. */
  privateKeyNonce: string;
}

type SodiumLike = typeof sodium & {
  loadSumoVersion?: () => void;
  crypto_scalarmult_base?: (privateKey: Uint8Array) => Uint8Array;
};

let readyPromise: Promise<void> | null = null;

/**
 * Ensures libsodium is initialized before running any cryptographic primitive.
 * Calls `loadSumoVersion()` first so web/Node builds expose `crypto_pwhash`
 * (no-op on native Android/iOS where full C libsodium is already linked).
 */
export async function ensureSodiumReady(lib: SodiumLike = sodium): Promise<void> {
  if (!readyPromise || lib !== sodium) {
    lib.loadSumoVersion?.();
    const promise = Promise.resolve(lib.ready);
    if (lib === sodium) {
      readyPromise = promise;
    }
    await promise;
    return;
  }
  await readyPromise;
}

/**
 * Deterministic email normalization matching Django (`email.strip().lower()`).
 * Email acts as the deterministic KDF salt source (no `kdf_salt` column in DB).
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function zeroBytes(bytes: Uint8Array): void {
  bytes.fill(0);
}

/**
 * Bitwarden-style zero-knowledge password split:
 * 1. `salt = BLAKE2b-128(normalizeEmail(email))`
 * 2. `masterKey = Argon2id(password, salt, OPSLIMIT_INTERACTIVE, MEMLIMIT_INTERACTIVE)`
 * 3. `backupKey = KDF(subkey_id=1, ctx="TASKAUTH", masterKey)` (never leaves device)
 * 4. `authSecret = Base64_ORIGINAL(KDF(subkey_id=2, ctx="TASKAUTH", masterKey))`
 */
export async function deriveAuthAndBackupKeys(
  email: string,
  password: string,
  lib: SodiumLike = sodium,
): Promise<DerivedAuthKeys> {
  await ensureSodiumReady(lib);

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw new Error('Email is required for key derivation.');
  }
  if (!password) {
    throw new Error('Password is required for key derivation.');
  }

  const salt = lib.crypto_generichash(
    CRYPTO_CONTRACT.SALT_BYTES,
    normalizedEmail,
    null,
  );
  const masterKey = lib.crypto_pwhash(
    CRYPTO_CONTRACT.MASTER_KEY_BYTES,
    password,
    salt,
    lib.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    lib.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    lib.crypto_pwhash_ALG_ARGON2ID13,
  );

  try {
    const backupKey = lib.crypto_kdf_derive_from_key(
      CRYPTO_CONTRACT.BACKUP_KEY_BYTES,
      CRYPTO_CONTRACT.BACKUP_SUBKEY_ID,
      CRYPTO_CONTRACT.KDF_CONTEXT,
      masterKey,
    );
    const authSecretBytes = lib.crypto_kdf_derive_from_key(
      CRYPTO_CONTRACT.AUTH_SECRET_BYTES,
      CRYPTO_CONTRACT.AUTH_SECRET_SUBKEY_ID,
      CRYPTO_CONTRACT.KDF_CONTEXT,
      masterKey,
    );

    try {
      const authSecret = lib.to_base64(authSecretBytes, lib.base64_variants.ORIGINAL);
      return {
        normalizedEmail,
        backupKey,
        authSecret,
      };
    } finally {
      zeroBytes(authSecretBytes);
    }
  } finally {
    zeroBytes(masterKey);
  }
}

/**
 * Generates an X25519 key pair (`crypto_box_keypair`) and encrypts the 32-byte
 * private key with `backupKey` + random 24-byte nonce via XChaCha20-Poly1305.
 * All returned strings use strict Standard Base64 (`base64_variants.ORIGINAL`).
 */
export async function generateAndEncryptKeyPair(
  backupKey: Uint8Array,
  lib: SodiumLike = sodium,
): Promise<GeneratedEncryptedKeyPair> {
  await ensureSodiumReady(lib);

  if (backupKey.length !== CRYPTO_CONTRACT.BACKUP_KEY_BYTES) {
    throw new Error(`backupKey must be ${CRYPTO_CONTRACT.BACKUP_KEY_BYTES} bytes.`);
  }

  const keyPair = lib.crypto_box_keypair();
  const nonce = lib.randombytes_buf(CRYPTO_CONTRACT.PRIVATE_KEY_NONCE_BYTES);

  try {
    // Pass empty string '' (not null) for AAD: react-native-libsodium's native JSI
    // binding requires `typeof additional_data === 'string'` and passes 0-byte AAD.
    const encryptedPrivateKeyBytes = lib.crypto_aead_xchacha20poly1305_ietf_encrypt(
      keyPair.privateKey,
      '',
      null,
      nonce,
      backupKey,
    );

    if (
      keyPair.publicKey.length !== CRYPTO_CONTRACT.PUBLIC_KEY_BYTES ||
      keyPair.privateKey.length !== CRYPTO_CONTRACT.PRIVATE_KEY_BYTES ||
      nonce.length !== CRYPTO_CONTRACT.PRIVATE_KEY_NONCE_BYTES ||
      encryptedPrivateKeyBytes.length !== CRYPTO_CONTRACT.ENCRYPTED_PRIVATE_KEY_BYTES
    ) {
      throw new Error('Generated key material did not match cryptographic contract lengths.');
    }

    return {
      publicKey: lib.to_base64(keyPair.publicKey, lib.base64_variants.ORIGINAL),
      privateKey: lib.to_base64(keyPair.privateKey, lib.base64_variants.ORIGINAL),
      encryptedPrivateKey: lib.to_base64(
        encryptedPrivateKeyBytes,
        lib.base64_variants.ORIGINAL,
      ),
      privateKeyNonce: lib.to_base64(nonce, lib.base64_variants.ORIGINAL),
    };
  } finally {
    zeroBytes(keyPair.privateKey);
  }
}

function verifyKeyPairMatchesPublicKey(
  privateKeyBytes: Uint8Array,
  expectedPublicKeyBytes: Uint8Array,
  lib: SodiumLike,
): void {
  if (typeof lib.crypto_scalarmult_base === 'function') {
    const derivedPublicKey = lib.crypto_scalarmult_base(privateKeyBytes);
    if (!constantTimeEqual(derivedPublicKey, expectedPublicKeyBytes)) {
      throw new Error('Decrypted private key does not match account public key.');
    }
    return;
  }

  // Fallback for react-native-libsodium native JSI builds where `crypto_scalarmult_base`
  // is not bound: X25519 sealed-box round-trip succeeds if and only if sk corresponds to pk.
  const challenge = lib.randombytes_buf(32);
  const sealed = lib.crypto_box_seal(challenge, expectedPublicKeyBytes);
  let opened: Uint8Array;
  try {
    opened = lib.crypto_box_seal_open(sealed, expectedPublicKeyBytes, privateKeyBytes);
  } catch {
    throw new Error('Decrypted private key does not match account public key.');
  }
  if (!constantTimeEqual(opened, challenge)) {
    throw new Error('Decrypted private key does not match account public key.');
  }
}

/**
 * Decrypts the server-stored `encrypted_private_key` backup with the re-derived
 * `backupKey` + `private_key_nonce`, verifies it corresponds to `expectedPublicKey`,
 * and returns the decrypted private key encoded in Standard Base64 (RFC 4648).
 */
export async function decryptPrivateKeyBackup(
  encryptedPrivateKey: string,
  nonce: string,
  backupKey: Uint8Array,
  expectedPublicKey: string,
  lib: SodiumLike = sodium,
): Promise<string> {
  await ensureSodiumReady(lib);

  if (backupKey.length !== CRYPTO_CONTRACT.BACKUP_KEY_BYTES) {
    throw new Error(`backupKey must be ${CRYPTO_CONTRACT.BACKUP_KEY_BYTES} bytes.`);
  }

  const ciphertextBytes = lib.from_base64(
    encryptedPrivateKey,
    lib.base64_variants.ORIGINAL,
  );
  const nonceBytes = lib.from_base64(nonce, lib.base64_variants.ORIGINAL);
  const expectedPublicKeyBytes = lib.from_base64(
    expectedPublicKey,
    lib.base64_variants.ORIGINAL,
  );

  if (ciphertextBytes.length !== CRYPTO_CONTRACT.ENCRYPTED_PRIVATE_KEY_BYTES) {
    throw new Error('Invalid encrypted private key length.');
  }
  if (nonceBytes.length !== CRYPTO_CONTRACT.PRIVATE_KEY_NONCE_BYTES) {
    throw new Error('Invalid private key nonce length.');
  }
  if (expectedPublicKeyBytes.length !== CRYPTO_CONTRACT.PUBLIC_KEY_BYTES) {
    throw new Error('Invalid expected public key length.');
  }

  const privateKeyBytes = lib.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    ciphertextBytes,
    '',
    nonceBytes,
    backupKey,
  );

  try {
    if (privateKeyBytes.length !== CRYPTO_CONTRACT.PRIVATE_KEY_BYTES) {
      throw new Error('Decrypted private key has invalid length.');
    }

    verifyKeyPairMatchesPublicKey(privateKeyBytes, expectedPublicKeyBytes, lib);

    return lib.to_base64(privateKeyBytes, lib.base64_variants.ORIGINAL);
  } finally {
    zeroBytes(privateKeyBytes);
  }
}

/** Securely wipes a byte array after use (e.g. `backupKey` after login/register). */
export function wipeKeyMaterial(bytes: Uint8Array | null | undefined): void {
  if (bytes) {
    zeroBytes(bytes);
  }
}
