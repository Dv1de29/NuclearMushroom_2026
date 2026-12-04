import * as SecureStore from 'expo-secure-store';

export const SECURE_STORAGE_KEYS = {
  ACCESS_TOKEN: 'nm_access_token',
  REFRESH_TOKEN: 'nm_refresh_token',
  PRIVATE_KEY: 'nm_x25519_private_key',
} as const;

export interface SecureKeyValueAdapter {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface StoredSecureSession {
  accessToken: string | null;
  refreshToken: string | null;
  privateKey: string | null;
}

export interface SaveSecureSessionInput {
  accessToken: string;
  refreshToken: string;
  privateKey: string;
}

export interface UpdateSecureTokensInput {
  accessToken: string;
  refreshToken: string;
}

export interface SecureSessionStorage {
  saveSession(session: SaveSecureSessionInput): Promise<void>;
  /** Saves JWT tokens only and clears any stale private key (used while `must_change_password=true`). */
  saveTokensOnly(tokens: UpdateSecureTokensInput): Promise<void>;
  updateTokens(tokens: UpdateSecureTokensInput): Promise<void>;
  getAccessToken(): Promise<string | null>;
  getRefreshToken(): Promise<string | null>;
  getPrivateKey(): Promise<string | null>;
  loadSession(): Promise<StoredSecureSession>;
  hasTokens(): Promise<boolean>;
  hasCompleteSession(): Promise<boolean>;
  clearSession(): Promise<void>;
}

const expoSecureStoreAdapter: SecureKeyValueAdapter = {
  getItemAsync: (key) => SecureStore.getItemAsync(key),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key),
};

/**
 * Hardware-backed secure session storage (`expo-secure-store` / Android Keystore).
 *
 * SECURITY: JWT tokens and the decrypted X25519 private key MUST ONLY be stored
 * here — NEVER in Redux persisted slices or MMKV.
 */
export function createSecureSessionStorage(
  adapter: SecureKeyValueAdapter = expoSecureStoreAdapter,
): SecureSessionStorage {
  let cachedAccessToken: string | null | undefined;
  let cachedRefreshToken: string | null | undefined;
  let cachedPrivateKey: string | null | undefined;

  async function readKey(
    key: string,
    getCached: () => string | null | undefined,
    setCached: (val: string | null) => void,
  ): Promise<string | null> {
    const cached = getCached();
    if (cached !== undefined) {
      return cached;
    }
    const stored = await adapter.getItemAsync(key);
    setCached(stored);
    return stored;
  }

  return {
    async saveSession({ accessToken, refreshToken, privateKey }) {
      await Promise.all([
        adapter.setItemAsync(SECURE_STORAGE_KEYS.ACCESS_TOKEN, accessToken),
        adapter.setItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN, refreshToken),
        adapter.setItemAsync(SECURE_STORAGE_KEYS.PRIVATE_KEY, privateKey),
      ]);
      cachedAccessToken = accessToken;
      cachedRefreshToken = refreshToken;
      cachedPrivateKey = privateKey;
    },

    async saveTokensOnly({ accessToken, refreshToken }) {
      await Promise.all([
        adapter.setItemAsync(SECURE_STORAGE_KEYS.ACCESS_TOKEN, accessToken),
        adapter.setItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN, refreshToken),
        adapter.deleteItemAsync(SECURE_STORAGE_KEYS.PRIVATE_KEY),
      ]);
      cachedAccessToken = accessToken;
      cachedRefreshToken = refreshToken;
      cachedPrivateKey = null;
    },

    async updateTokens({ accessToken, refreshToken }) {
      await Promise.all([
        adapter.setItemAsync(SECURE_STORAGE_KEYS.ACCESS_TOKEN, accessToken),
        adapter.setItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN, refreshToken),
      ]);
      cachedAccessToken = accessToken;
      cachedRefreshToken = refreshToken;
    },

    getAccessToken() {
      return readKey(
        SECURE_STORAGE_KEYS.ACCESS_TOKEN,
        () => cachedAccessToken,
        (val) => {
          cachedAccessToken = val;
        },
      );
    },

    getRefreshToken() {
      return readKey(
        SECURE_STORAGE_KEYS.REFRESH_TOKEN,
        () => cachedRefreshToken,
        (val) => {
          cachedRefreshToken = val;
        },
      );
    },

    getPrivateKey() {
      return readKey(
        SECURE_STORAGE_KEYS.PRIVATE_KEY,
        () => cachedPrivateKey,
        (val) => {
          cachedPrivateKey = val;
        },
      );
    },

    async loadSession() {
      const [accessToken, refreshToken, privateKey] = await Promise.all([
        adapter.getItemAsync(SECURE_STORAGE_KEYS.ACCESS_TOKEN),
        adapter.getItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN),
        adapter.getItemAsync(SECURE_STORAGE_KEYS.PRIVATE_KEY),
      ]);
      cachedAccessToken = accessToken;
      cachedRefreshToken = refreshToken;
      cachedPrivateKey = privateKey;
      return { accessToken, refreshToken, privateKey };
    },

    async hasTokens() {
      const { accessToken, refreshToken } = await this.loadSession();
      return Boolean(accessToken && refreshToken);
    },

    async hasCompleteSession() {
      const { accessToken, refreshToken, privateKey } = await this.loadSession();
      return Boolean(accessToken && refreshToken && privateKey);
    },

    async clearSession() {
      cachedAccessToken = null;
      cachedRefreshToken = null;
      cachedPrivateKey = null;
      await Promise.all([
        adapter.deleteItemAsync(SECURE_STORAGE_KEYS.ACCESS_TOKEN),
        adapter.deleteItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN),
        adapter.deleteItemAsync(SECURE_STORAGE_KEYS.PRIVATE_KEY),
      ]);
    },
  };
}

export const secureSessionStorage = createSecureSessionStorage();
