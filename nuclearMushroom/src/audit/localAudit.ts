export type LocalAuditAction =
  | 'REGISTER'
  | 'ACCOUNT_ACTIVATED'
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGOUT'
  | 'KEY_DECRYPTED'
  | 'PASSWORD_CHANGED'
  | 'PUSH_REGISTERED'
  | 'PUSH_UNREGISTERED'
  | 'NOTIFICATION_OPENED';

export type LocalAuditDetailValue = string | number | boolean | null;
export type LocalAuditDetails = Record<string, LocalAuditDetailValue>;

export interface LocalAuditEntry {
  id: string;
  action: LocalAuditAction;
  timestamp: string;
  actorEmail?: string;
  details: LocalAuditDetails;
}

export interface LocalAuditStorageAdapter {
  append(entry: LocalAuditEntry): Promise<void>;
  list(limit?: number): Promise<LocalAuditEntry[]>;
  clear(): Promise<void>;
}

/**
 * Minimal executor interface matching `expo-sqlite` (including SQLCipher-backed
 * databases) so the team can plug in the encrypted local DB on boot without
 * coupling auth to database initialization order.
 */
export interface SqliteAuditExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: (string | number | null)[]): Promise<unknown>;
  getAllAsync<T>(source: string, params?: (string | number | null)[]): Promise<T[]>;
}

const FORBIDDEN_AUDIT_KEYS = new Set([
  'password',
  'passwd',
  'auth_secret',
  'authsecret',
  'master_key',
  'masterkey',
  'backup_key',
  'backupkey',
  'private_key',
  'privatekey',
  'encrypted_private_key',
  'encryptedprivatekey',
  'private_key_nonce',
  'privatekeynonce',
  'access',
  'access_token',
  'accesstoken',
  'refresh',
  'refresh_token',
  'refreshtoken',
  'token',
  'jwt',
  'authorization',
  'secret',
]);

/** Validates that local audit details contain no forbidden secret or token field names. */
function sanitizeAuditDetails(details?: LocalAuditDetails): LocalAuditDetails {
  if (!details) return {};
  const sanitized: LocalAuditDetails = {};
  for (const [key, value] of Object.entries(details)) {
    const normalizedKey = key.trim().toLowerCase();
    if (FORBIDDEN_AUDIT_KEYS.has(normalizedKey)) {
      throw new Error(`Refusing to log sensitive key "${key}" to local audit log.`);
    }
    sanitized[key] = value;
  }
  return sanitized;
}

/** Generates a unique timestamp-prefixed identifier for a local audit entry. */
function generateEntryId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  return `${Date.now()}-${randomPart}`;
}

/**
 * Default in-memory ring-buffer adapter. Does NOT write to unencrypted MMKV.
 * Entries recorded before SQLCipher finishes opening can be flushed automatically
 * when `localAuditLogger.setAdapter(createSqlCipherAuditAdapter(db))` is called.
 */
export function createInMemoryAuditAdapter(maxEntries = 500): LocalAuditStorageAdapter {
  const entries: LocalAuditEntry[] = [];

  return {
    async append(entry) {
      entries.push(entry);
      if (entries.length > maxEntries) {
        entries.splice(0, entries.length - maxEntries);
      }
    },
    async list(limit = 100) {
      return entries.slice(-limit).reverse();
    },
    async clear() {
      entries.length = 0;
    },
  };
}

/**
 * Ready-to-wire `expo-sqlite` SQLCipher adapter.
 *
 * Call `localAuditLogger.setAdapter(createSqlCipherAuditAdapter(db))` once the
 * encrypted local database is initialized.
 */
export function createSqlCipherAuditAdapter(
  db: SqliteAuditExecutor,
): LocalAuditStorageAdapter {
  let initialized = false;

  async function ensureSchema(): Promise<void> {
    if (initialized) return;
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS local_audit_log (
        id TEXT PRIMARY KEY NOT NULL,
        action TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        actor_email TEXT,
        details_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_local_audit_timestamp
        ON local_audit_log (timestamp DESC);
    `);
    initialized = true;
  }

  return {
    async append(entry) {
      await ensureSchema();
      await db.runAsync(
        `INSERT INTO local_audit_log (id, action, timestamp, actor_email, details_json)
         VALUES (?, ?, ?, ?, ?)`,
        [
          entry.id,
          entry.action,
          entry.timestamp,
          entry.actorEmail ?? null,
          JSON.stringify(entry.details),
        ],
      );
    },
    async list(limit = 100) {
      await ensureSchema();
      const rows = await db.getAllAsync<{
        id: string;
        action: LocalAuditAction;
        timestamp: string;
        actor_email: string | null;
        details_json: string;
      }>(
        `SELECT id, action, timestamp, actor_email, details_json
         FROM local_audit_log
         ORDER BY timestamp DESC
         LIMIT ?`,
        [limit],
      );
      return rows.map((row) => ({
        id: row.id,
        action: row.action,
        timestamp: row.timestamp,
        actorEmail: row.actor_email ?? undefined,
        details: JSON.parse(row.details_json) as LocalAuditDetails,
      }));
    },
    async clear() {
      await ensureSchema();
      await db.runAsync('DELETE FROM local_audit_log');
    },
  };
}

export interface LogLocalAuditOptions {
  actorEmail?: string;
  details?: LocalAuditDetails;
}

export interface LocalAuditLogger {
  log(action: LocalAuditAction, options?: LogLocalAuditOptions): Promise<LocalAuditEntry>;
  getEntries(limit?: number): Promise<LocalAuditEntry[]>;
  clear(): Promise<void>;
  setAdapter(
    nextAdapter: LocalAuditStorageAdapter,
    options?: { flushExisting?: boolean },
  ): Promise<void>;
}

/** Creates a client-side security audit logger backed by an interchangeable storage adapter. */
export function createLocalAuditLogger(
  initialAdapter: LocalAuditStorageAdapter = createInMemoryAuditAdapter(),
): LocalAuditLogger {
  let adapter = initialAdapter;

  return {
    async log(action, options = {}) {
      const safeDetails = sanitizeAuditDetails(options.details);
      const entry: LocalAuditEntry = {
        id: generateEntryId(),
        action,
        timestamp: new Date().toISOString(),
        actorEmail: options.actorEmail?.trim().toLowerCase() || undefined,
        details: safeDetails,
      };
      await adapter.append(entry);
      return entry;
    },

    async getEntries(limit = 100) {
      return adapter.list(limit);
    },

    async clear() {
      await adapter.clear();
    },

    async setAdapter(nextAdapter, { flushExisting = true } = {}) {
      if (flushExisting) {
        const existing = await adapter.list(500);
        // `list` returns newest-first; replay oldest-first into the new durable adapter.
        for (const entry of existing.reverse()) {
          await nextAdapter.append(entry);
        }
      }
      adapter = nextAdapter;
    },
  };
}

export const localAuditLogger = createLocalAuditLogger();
