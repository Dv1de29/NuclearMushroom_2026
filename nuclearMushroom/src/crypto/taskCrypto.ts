import sodium from 'react-native-libsodium';

import { secureSessionStorage } from '@/auth/secureStorage';

import { ensureSodiumReady, wipeKeyMaterial } from './authCrypto';

/**
 * Cryptographic contract matching `backend/api/models.py` (`Task` and `TaskKey`):
 * - Task content (`{"title", "description"}` JSON): XChaCha20-Poly1305 with a
 *   random 256-bit `taskKey` and a fresh 24-byte `nonce` (32 Standard Base64 chars).
 * - Per-reader `TaskKey`: `crypto_box_easy` (X25519 + XSalsa20-Poly1305) wrapping
 *   the 32-byte `taskKey` into 48 bytes (64 Standard Base64 chars) with a fresh
 *   24-byte `key_nonce` (32 Standard Base64 chars).
 */
export const TASK_CRYPTO_CONTRACT = {
  TASK_KEY_BYTES: 32,
  TASK_NONCE_BYTES: 24,
  POLY1305_TAG_BYTES: 16,
  WRAPPED_KEY_BYTES: 48,
  WRAPPED_KEY_NONCE_BYTES: 24,
  X25519_KEY_BYTES: 32,
} as const;

export interface TaskPlaintextContent {
  title: string;
  description: string;
}

export interface EncryptedTaskContent {
  /** Standard Base64 (RFC 4648) of XChaCha20-Poly1305 ciphertext + 16B tag. */
  ciphertext: string;
  /** Standard Base64 (RFC 4648) of fresh 24-byte nonce (32 chars). */
  nonce: string;
}

export interface WrappedTaskKey {
  /** Standard Base64 (RFC 4648) of 48 bytes (32B key + 16B MAC = 64 chars). */
  encrypted_key: string;
  /** Standard Base64 (RFC 4648) of random 24-byte nonce (32 chars). */
  key_nonce: string;
}

export interface RecipientPublicKey {
  userId: number;
  publicKey: string;
}

export interface RecipientWrappedTaskKey extends WrappedTaskKey {
  user: number;
}

type SodiumLike = typeof sodium & {
  loadSumoVersion?: () => void;
};

/** Generates a random 256-bit (32-byte) symmetric key for a single task. */
export async function generateTaskKey(lib: SodiumLike = sodium): Promise<Uint8Array> {
  await ensureSodiumReady(lib);
  return lib.randombytes_buf(TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES);
}

/**
 * Encrypts `{ title, description }` JSON with XChaCha20-Poly1305 using a fresh
 * 24-byte nonce. Always generates a new nonce on every save/edit.
 */
export async function encryptTaskContent(
  content: TaskPlaintextContent,
  taskKey: Uint8Array,
  lib: SodiumLike = sodium,
): Promise<EncryptedTaskContent> {
  await ensureSodiumReady(lib);

  if (taskKey.length !== TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES) {
    throw new Error(`taskKey must be ${TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES} bytes.`);
  }

  const plaintextJson = JSON.stringify({
    title: content.title,
    description: content.description,
  });
  const nonce = lib.randombytes_buf(TASK_CRYPTO_CONTRACT.TASK_NONCE_BYTES);

  // Empty string '' for AAD: required by react-native-libsodium native JSI binding.
  const ciphertextBytes = lib.crypto_aead_xchacha20poly1305_ietf_encrypt(
    plaintextJson,
    '',
    null,
    nonce,
    taskKey,
  );

  return {
    ciphertext: lib.to_base64(ciphertextBytes, lib.base64_variants.ORIGINAL),
    nonce: lib.to_base64(nonce, lib.base64_variants.ORIGINAL),
  };
}

/**
 * Decrypts `Task.ciphertext` + `Task.nonce` with the unwrapped 32-byte `taskKey`
 * and validates the JSON `{ title, description }` structure.
 */
export async function decryptTaskContent(
  ciphertextB64: string,
  nonceB64: string,
  taskKey: Uint8Array,
  lib: SodiumLike = sodium,
): Promise<TaskPlaintextContent> {
  await ensureSodiumReady(lib);

  if (taskKey.length !== TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES) {
    throw new Error(`taskKey must be ${TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES} bytes.`);
  }

  const ciphertextBytes = lib.from_base64(ciphertextB64, lib.base64_variants.ORIGINAL);
  const nonceBytes = lib.from_base64(nonceB64, lib.base64_variants.ORIGINAL);

  if (nonceBytes.length !== TASK_CRYPTO_CONTRACT.TASK_NONCE_BYTES) {
    throw new Error('Invalid task nonce length.');
  }
  if (ciphertextBytes.length < TASK_CRYPTO_CONTRACT.POLY1305_TAG_BYTES) {
    throw new Error('Invalid task ciphertext length.');
  }

  const plaintextBytes = lib.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    ciphertextBytes,
    '',
    nonceBytes,
    taskKey,
  );

  try {
    const jsonText = lib.to_string(plaintextBytes);
    const parsed: unknown = JSON.parse(jsonText);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof (parsed as Record<string, unknown>).title !== 'string' ||
      typeof (parsed as Record<string, unknown>).description !== 'string'
    ) {
      throw new Error('Decrypted task payload does not match { title, description }.');
    }
    return {
      title: (parsed as { title: string }).title,
      description: (parsed as { description: string }).description,
    };
  } finally {
    wipeKeyMaterial(plaintextBytes);
  }
}

/**
 * Locks a 32-byte `taskKey` for one reader using `crypto_box_easy`
 * (X25519 + XSalsa20-Poly1305: sender private key + recipient public key).
 */
export async function wrapTaskKeyForRecipient(
  taskKey: Uint8Array,
  recipientPublicKeyB64: string,
  senderPrivateKeyB64: string,
  lib: SodiumLike = sodium,
): Promise<WrappedTaskKey> {
  await ensureSodiumReady(lib);

  if (taskKey.length !== TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES) {
    throw new Error(`taskKey must be ${TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES} bytes.`);
  }

  const recipientPub = lib.from_base64(
    recipientPublicKeyB64,
    lib.base64_variants.ORIGINAL,
  );
  const senderPriv = lib.from_base64(
    senderPrivateKeyB64,
    lib.base64_variants.ORIGINAL,
  );

  try {
    if (recipientPub.length !== TASK_CRYPTO_CONTRACT.X25519_KEY_BYTES) {
      throw new Error('Invalid recipient public key length.');
    }
    if (senderPriv.length !== TASK_CRYPTO_CONTRACT.X25519_KEY_BYTES) {
      throw new Error('Invalid sender private key length.');
    }

    const keyNonce = lib.randombytes_buf(TASK_CRYPTO_CONTRACT.WRAPPED_KEY_NONCE_BYTES);
    const encryptedKey = lib.crypto_box_easy(taskKey, keyNonce, recipientPub, senderPriv);

    if (encryptedKey.length !== TASK_CRYPTO_CONTRACT.WRAPPED_KEY_BYTES) {
      throw new Error('Wrapped task key length mismatch.');
    }

    return {
      encrypted_key: lib.to_base64(encryptedKey, lib.base64_variants.ORIGINAL),
      key_nonce: lib.to_base64(keyNonce, lib.base64_variants.ORIGINAL),
    };
  } finally {
    wipeKeyMaterial(senderPriv);
  }
}

/**
 * Opens a `TaskKey` row (`encrypted_key` + `key_nonce`) using the reader's X25519
 * private key and the public key of `wrapped_by`.
 */
export async function unwrapTaskKey(
  encryptedKeyB64: string,
  keyNonceB64: string,
  wrappedByPublicKeyB64: string,
  recipientPrivateKeyB64: string,
  lib: SodiumLike = sodium,
): Promise<Uint8Array> {
  await ensureSodiumReady(lib);

  const encryptedKey = lib.from_base64(encryptedKeyB64, lib.base64_variants.ORIGINAL);
  const keyNonce = lib.from_base64(keyNonceB64, lib.base64_variants.ORIGINAL);
  const wrappedByPub = lib.from_base64(
    wrappedByPublicKeyB64,
    lib.base64_variants.ORIGINAL,
  );
  const recipientPriv = lib.from_base64(
    recipientPrivateKeyB64,
    lib.base64_variants.ORIGINAL,
  );

  try {
    if (encryptedKey.length !== TASK_CRYPTO_CONTRACT.WRAPPED_KEY_BYTES) {
      throw new Error('Invalid encrypted_key length.');
    }
    if (keyNonce.length !== TASK_CRYPTO_CONTRACT.WRAPPED_KEY_NONCE_BYTES) {
      throw new Error('Invalid key_nonce length.');
    }
    if (wrappedByPub.length !== TASK_CRYPTO_CONTRACT.X25519_KEY_BYTES) {
      throw new Error('Invalid wrapped_by public key length.');
    }
    if (recipientPriv.length !== TASK_CRYPTO_CONTRACT.X25519_KEY_BYTES) {
      throw new Error('Invalid recipient private key length.');
    }

    const taskKey = lib.crypto_box_open_easy(
      encryptedKey,
      keyNonce,
      wrappedByPub,
      recipientPriv,
    );

    if (taskKey.length !== TASK_CRYPTO_CONTRACT.TASK_KEY_BYTES) {
      throw new Error('Unwrapped task key has invalid length.');
    }
    return taskKey;
  } finally {
    wipeKeyMaterial(recipientPriv);
  }
}

/**
 * Rewraps a task key for one or more delegation targets (single user or every
 * member of a group hand-off), wiping the plaintext `taskKey` immediately after.
 */
export async function rewrapTaskKeyForRecipients(
  existingWrappedKey: WrappedTaskKey,
  wrappedByPublicKeyB64: string,
  delegatorPrivateKeyB64: string,
  recipients: RecipientPublicKey[],
  lib: SodiumLike = sodium,
): Promise<RecipientWrappedTaskKey[]> {
  const taskKey = await unwrapTaskKey(
    existingWrappedKey.encrypted_key,
    existingWrappedKey.key_nonce,
    wrappedByPublicKeyB64,
    delegatorPrivateKeyB64,
    lib,
  );

  try {
    const wrappedForAll: RecipientWrappedTaskKey[] = [];
    for (const recipient of recipients) {
      const wrapped = await wrapTaskKeyForRecipient(
        taskKey,
        recipient.publicKey,
        delegatorPrivateKeyB64,
        lib,
      );
      wrappedForAll.push({
        user: recipient.userId,
        ...wrapped,
      });
    }
    return wrappedForAll;
  } finally {
    wipeKeyMaterial(taskKey);
  }
}

/**
 * Convenience helper for UI/thunks: reads the active user's X25519 private key
 * strictly from `expo-secure-store`, unwraps the task key, decrypts the task
 * title & description, and immediately zeroes the task key from memory.
 */
export async function decryptTaskWithStoredPrivateKey(params: {
  ciphertext: string;
  nonce: string;
  encryptedKey: string;
  keyNonce: string;
  wrappedByPublicKey: string;
  lib?: SodiumLike;
}): Promise<TaskPlaintextContent> {
  const privateKey = await secureSessionStorage.getPrivateKey();
  if (!privateKey) {
    throw new Error('Missing local private key in secure storage.');
  }

  const taskKey = await unwrapTaskKey(
    params.encryptedKey,
    params.keyNonce,
    params.wrappedByPublicKey,
    privateKey,
    params.lib,
  );
  try {
    return await decryptTaskContent(params.ciphertext, params.nonce, taskKey, params.lib);
  } finally {
    wipeKeyMaterial(taskKey);
  }
}
