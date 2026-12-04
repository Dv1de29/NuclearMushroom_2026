import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import sodium from 'react-native-libsodium';

import {
  createSqlCipherAuditAdapter,
  type LocalAuditLogger,
  localAuditLogger,
  type SqliteAuditExecutor,
} from '@/audit/localAudit';
import type { SecureKeyValueAdapter } from '@/auth/secureStorage';
import { ensureSodiumReady, wipeKeyMaterial } from '@/crypto/authCrypto';

export const ENCRYPTED_LOCAL_DB_NAME = 'nuclear_mushroom_secure.db';
export const SQLCIPHER_KEY_STORAGE_KEY = 'nm_sqlcipher_key_hex';

const HEX_64_RE = /^[0-9a-f]{64}$/i;

export interface SqlCipherDatabaseHandle extends SqliteAuditExecutor {
  getFirstAsync<T>(
    source: string,
    params?: (string | number | null)[],
  ): Promise<T | null>;
}

export interface EncryptedLocalDbResult {
  db: SqlCipherDatabaseHandle;
  cipherVersion: string | null;
  isSqlCipherActive: boolean;
}

export interface EncryptedLocalDbDeps {
  dbName?: string;
  openDatabaseAsync?: (name: string) => Promise<SqlCipherDatabaseHandle>;
  secureStore?: Pick<SecureKeyValueAdapter, 'getItemAsync' | 'setItemAsync'>;
  generateHexKey?: () => Promise<string>;
  auditLogger?: LocalAuditLogger;
  logger?: Pick<Console, 'warn' | 'error'>;
}

/** Generates a cryptographically random 256-bit (64-hex) raw key for SQLCipher. */
async function generateRandomHexKey(): Promise<string> {
  await ensureSodiumReady();
  const keyBytes = sodium.randombytes_buf(32);
  try {
    return sodium.to_hex(keyBytes);
  } finally {
    wipeKeyMaterial(keyBytes);
  }
}

/** Reads the persisted SQLCipher key from `expo-secure-store`, or generates and stores one on first launch. */
async function getOrCreateSqlCipherKeyHex(
  secureStore: Pick<SecureKeyValueAdapter, 'getItemAsync' | 'setItemAsync'>,
  generateHexKey: () => Promise<string>,
): Promise<string> {
  const existing = await secureStore.getItemAsync(SQLCIPHER_KEY_STORAGE_KEY);
  if (existing && HEX_64_RE.test(existing)) {
    return existing.toLowerCase();
  }

  const freshHex = (await generateHexKey()).trim().toLowerCase();
  if (!HEX_64_RE.test(freshHex)) {
    throw new Error('Generated SQLCipher key must be exactly 64 hex characters (32 bytes).');
  }

  await secureStore.setItemAsync(SQLCIPHER_KEY_STORAGE_KEY, freshHex);
  return freshHex;
}

/**
 * Opens the app's encrypted SQLite database via `expo-sqlite` + SQLCipher:
 * 1. Retrieves or generates a random 32-byte (64-hex) raw key stored strictly in `expo-secure-store`.
 * 2. Executes `PRAGMA key = "x'<64-hex-chars>'"` immediately after opening.
 * 3. Verifies `PRAGMA cipher_version` and logs a clear error if SQLCipher is missing from the native binary.
 * 4. Attaches `createSqlCipherAuditAdapter(db)` to `localAuditLogger` so client audit logs persist encrypted at rest.
 */
export async function openEncryptedLocalDb(
  deps: EncryptedLocalDbDeps = {},
): Promise<EncryptedLocalDbResult> {
  const dbName = deps.dbName ?? ENCRYPTED_LOCAL_DB_NAME;
  const openDb =
    deps.openDatabaseAsync ??
    ((name: string) => SQLite.openDatabaseAsync(name) as Promise<SqlCipherDatabaseHandle>);
  const secureStore = deps.secureStore ?? {
    getItemAsync: (key: string) => SecureStore.getItemAsync(key),
    setItemAsync: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  };
  const generateHexKey = deps.generateHexKey ?? generateRandomHexKey;
  const auditLogger = deps.auditLogger ?? localAuditLogger;
  const log = deps.logger ?? console;

  const hexKey = await getOrCreateSqlCipherKeyHex(secureStore, generateHexKey);
  const db = await openDb(dbName);

  // Raw 256-bit hex key bypasses SQLCipher's PBKDF2 derivation (already 256-bit CSPRNG entropy).
  await db.execAsync(`PRAGMA key = "x'${hexKey}'";`);

  const versionRow = await db.getFirstAsync<Record<string, unknown>>(
    'PRAGMA cipher_version;',
  );
  const rawVersion = versionRow
    ? (versionRow.cipher_version ?? Object.values(versionRow)[0])
    : null;
  const cipherVersion =
    typeof rawVersion === 'string' && rawVersion.trim().length > 0
      ? rawVersion.trim()
      : null;
  const isSqlCipherActive = cipherVersion !== null;

  if (!isSqlCipherActive) {
    log.error(
      '[encryptedLocalDb] SQLCipher is NOT active (PRAGMA cipher_version returned empty). ' +
        'Ensure ["expo-sqlite", { "useSQLCipher": true }] is enabled in app.json and rebuild with "npm run prebuild && npm run android".',
    );
  } else {
    await db.execAsync('PRAGMA journal_mode = WAL;');
  }

  await auditLogger.setAdapter(createSqlCipherAuditAdapter(db), {
    flushExisting: true,
  });

  return { db, cipherVersion, isSqlCipherActive };
}

let singletonInitPromise: Promise<EncryptedLocalDbResult> | null = null;

/** Idempotent startup initializer shared across the app lifecycle. */
export function initializeEncryptedLocalDb(): Promise<EncryptedLocalDbResult> {
  if (!singletonInitPromise) {
    singletonInitPromise = openEncryptedLocalDb().catch((error) => {
      singletonInitPromise = null;
      throw error;
    });
  }
  return singletonInitPromise;
}
