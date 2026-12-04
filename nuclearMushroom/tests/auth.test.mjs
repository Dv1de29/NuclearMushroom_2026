import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
globalThis.__DEV__ = false;

// Register Node 24 synchronous module hooks so we can import the actual TypeScript
// source modules (`@/crypto/authCrypto`, `@/services/api/client`, etc.) directly
// without native React Native / Expo runtime bindings.
const VIRTUAL_STUBS = new Map([
  [
    'react-native',
    `export const Platform = { OS: 'android', select: (obj) => obj.android ?? obj.default };`,
  ],
  [
    'expo-secure-store',
    `const store = new Map();
     export async function getItemAsync(k) { return store.has(k) ? store.get(k) : null; }
     export async function setItemAsync(k, v) { store.set(k, v); }
     export async function deleteItemAsync(k) { store.delete(k); }`,
  ],
  [
    'expo-sqlite',
    `export async function openDatabaseAsync() {
       throw new Error('Inject openDatabaseAsync in Node unit tests');
     }`,
  ],
  [
    'expo-clipboard',
    `let lastCopied = '';
     export async function setStringAsync(text) { lastCopied = text; return true; }
     export async function getStringAsync() { return lastCopied; }`,
  ],
  [
    'react-native-mmkv',
    `export function createMMKV() {
       const map = new Map();
       return {
         set: (k, v) => map.set(k, v),
         getString: (k) => map.get(k),
         remove: (k) => map.delete(k),
       };
     }`,
  ],
]);

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (VIRTUAL_STUBS.has(specifier)) {
      return { url: `virtual:${specifier}`, shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      const base = path.join(PROJECT_ROOT, 'src', specifier.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate)) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      if (!fs.existsSync(base)) {
        for (const candidate of [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
          if (fs.existsSync(candidate)) {
            return { url: pathToFileURL(candidate).href, shortCircuit: true };
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('virtual:')) {
      const key = url.slice('virtual:'.length);
      return {
        format: 'module',
        source: VIRTUAL_STUBS.get(key),
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const STANDARD_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

function assertStrictStandardBase64Bytes(value, expectedBytes, label) {
  assert.equal(typeof value, 'string', `${label} must be a string`);
  assert.equal(value.length % 4, 0, `${label} must be padded Standard Base64`);
  assert.match(value, STANDARD_BASE64_RE, `${label} must use RFC 4648 Standard Base64 alphabet`);
  const decoded = Buffer.from(value, 'base64');
  assert.equal(decoded.toString('base64'), value, `${label} must be canonical Standard Base64`);
  assert.equal(decoded.length, expectedBytes, `${label} must decode to ${expectedBytes} bytes`);
}

function createMemorySecureStoreAdapter() {
  const map = new Map();
  return {
    map,
    async getItemAsync(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItemAsync(key, value) {
      map.set(key, value);
    },
    async deleteItemAsync(key) {
      map.delete(key);
    },
  };
}

test('normalizeEmail trims whitespace and lowercases entire address', async () => {
  const { normalizeEmail } = await import('@/crypto/authCrypto');
  assert.equal(normalizeEmail('  Alice.Smith@Example.COM \n'), 'alice.smith@example.com');
  assert.equal(normalizeEmail('USER@DOMAIN.ORG'), 'user@domain.org');
});

test('E2EE crypto contract: deterministic split, Standard Base64 byte lengths, backup encrypt/decrypt & keypair verification', async () => {
  const sodiumMod = await import('libsodium-wrappers-sumo');
  const sodium = sodiumMod.default;
  await sodium.ready;

  const {
    CRYPTO_CONTRACT,
    deriveAuthAndBackupKeys,
    generateAndEncryptKeyPair,
    decryptPrivateKeyBackup,
    wipeKeyMaterial,
  } = await import('@/crypto/authCrypto');

  const d1 = await deriveAuthAndBackupKeys('  Alice@Example.COM ', 'Correct-Horse-42!', sodium);
  const d2 = await deriveAuthAndBackupKeys('alice@example.com', 'Correct-Horse-42!', sodium);

  assert.equal(d1.normalizedEmail, 'alice@example.com');
  assert.equal(d1.authSecret, d2.authSecret, 'Normalized email must yield identical auth_secret');
  assert.deepEqual(d1.backupKey, d2.backupKey, 'Normalized email must yield identical backup_key');
  assert.equal(d1.backupKey.length, CRYPTO_CONTRACT.BACKUP_KEY_BYTES);
  assertStrictStandardBase64Bytes(d1.authSecret, 32, 'auth_secret');

  // backupKey (subkey 1) and authSecret (subkey 2) must be distinct
  const backupKeyB64 = Buffer.from(d1.backupKey).toString('base64');
  assert.notEqual(backupKeyB64, d1.authSecret);

  const keyPair = await generateAndEncryptKeyPair(d1.backupKey, sodium);
  assertStrictStandardBase64Bytes(keyPair.publicKey, 32, 'public_key');
  assertStrictStandardBase64Bytes(keyPair.privateKey, 32, 'private_key');
  assertStrictStandardBase64Bytes(keyPair.privateKeyNonce, 24, 'private_key_nonce');
  assertStrictStandardBase64Bytes(keyPair.encryptedPrivateKey, 48, 'encrypted_private_key');

  // Decrypt using crypto_scalarmult_base path (web/Node)
  const decrypted = await decryptPrivateKeyBackup(
    keyPair.encryptedPrivateKey,
    keyPair.privateKeyNonce,
    d2.backupKey,
    keyPair.publicKey,
    sodium,
  );
  assert.equal(decrypted, keyPair.privateKey);

  // Decrypt using native fallback path (without crypto_scalarmult_base)
  const nativeLikeSodium = { ...sodium, crypto_scalarmult_base: undefined };
  const decryptedNativeFallback = await decryptPrivateKeyBackup(
    keyPair.encryptedPrivateKey,
    keyPair.privateKeyNonce,
    d2.backupKey,
    keyPair.publicKey,
    nativeLikeSodium,
  );
  assert.equal(decryptedNativeFallback, keyPair.privateKey);

  // Wrong password -> different backupKey -> decryption must fail
  const wrongDerived = await deriveAuthAndBackupKeys('alice@example.com', 'Wrong-Password-99!', sodium);
  await assert.rejects(
    () =>
      decryptPrivateKeyBackup(
        keyPair.encryptedPrivateKey,
        keyPair.privateKeyNonce,
        wrongDerived.backupKey,
        keyPair.publicKey,
        sodium,
      ),
  );

  // Mismatched expected public key must fail verification on both paths
  const otherPair = await generateAndEncryptKeyPair(d1.backupKey, sodium);
  await assert.rejects(
    () =>
      decryptPrivateKeyBackup(
        keyPair.encryptedPrivateKey,
        keyPair.privateKeyNonce,
        d2.backupKey,
        otherPair.publicKey,
        sodium,
      ),
    /does not match account public key/,
  );
  await assert.rejects(
    () =>
      decryptPrivateKeyBackup(
        keyPair.encryptedPrivateKey,
        keyPair.privateKeyNonce,
        d2.backupKey,
        otherPair.publicKey,
        nativeLikeSodium,
      ),
    /does not match account public key/,
  );

  // wipeKeyMaterial zeroes sensitive key bytes
  wipeKeyMaterial(d1.backupKey);
  assert.ok(d1.backupKey.every((b) => b === 0));
  wipeKeyMaterial(d2.backupKey);
  wipeKeyMaterial(wrongDerived.backupKey);
});

test('secureSessionStorage stores, updates, and wipes tokens and private key cleanly', async () => {
  const { createSecureSessionStorage, SECURE_STORAGE_KEYS } = await import('@/auth/secureStorage');
  const adapter = createMemorySecureStoreAdapter();
  const storage = createSecureSessionStorage(adapter);

  assert.equal(await storage.hasCompleteSession(), false);

  await storage.saveSession({
    accessToken: 'acc-1',
    refreshToken: 'ref-1',
    privateKey: 'priv-b64',
  });
  assert.equal(await storage.hasCompleteSession(), true);
  assert.equal(adapter.map.get(SECURE_STORAGE_KEYS.ACCESS_TOKEN), 'acc-1');
  assert.equal(adapter.map.get(SECURE_STORAGE_KEYS.PRIVATE_KEY), 'priv-b64');

  await storage.updateTokens({ accessToken: 'acc-2', refreshToken: 'ref-2' });
  assert.equal(await storage.getAccessToken(), 'acc-2');
  assert.equal(await storage.getRefreshToken(), 'ref-2');
  assert.equal(await storage.getPrivateKey(), 'priv-b64');

  await storage.clearSession();
  assert.equal(adapter.map.size, 0);
  assert.equal(await storage.hasCompleteSession(), false);
  assert.equal(await storage.getAccessToken(), null);
});

test('API client attaches Bearer token and coalesces concurrent 401s into a single refresh rotation', async () => {
  const { createSecureSessionStorage } = await import('@/auth/secureStorage');
  const { createApiClient } = await import('@/services/api/client');

  const adapterStore = createMemorySecureStoreAdapter();
  const storage = createSecureSessionStorage(adapterStore);
  await storage.saveSession({
    accessToken: 'expired-access',
    refreshToken: 'refresh-v1',
    privateKey: 'priv-key-preserved',
  });

  let refreshCallCount = 0;
  const seenAuthHeaders = [];
  let expiredNotifications = 0;

  const mockAxiosAdapter = async (config) => {
    const authHeader =
      typeof config.headers?.get === 'function'
        ? config.headers.get('Authorization')
        : config.headers?.Authorization;

    if (config.url === '/auth/refresh') {
      refreshCallCount += 1;
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      assert.equal(body.refresh, 'refresh-v1');
      assert.equal(authHeader, undefined, 'Refresh request must not send Authorization header');
      await new Promise((r) => setTimeout(r, 25));
      return {
        data: { access: 'fresh-access', refresh: 'refresh-v2' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }

    seenAuthHeaders.push(authHeader);
    if (authHeader === 'Bearer expired-access') {
      const error = new Error('Unauthorized');
      error.isAxiosError = true;
      error.config = config;
      error.response = {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: { detail: 'Token expired' },
      };
      throw error;
    }

    assert.equal(authHeader, 'Bearer fresh-access');
    return {
      data: { ok: true, path: config.url },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    };
  };

  const client = createApiClient({
    baseURL: 'https://10.0.2.2/api',
    storage,
    adapter: mockAxiosAdapter,
    onSessionExpired: () => {
      expiredNotifications += 1;
    },
  });

  // Fire 5 concurrent requests with expired access token
  const results = await Promise.all([
    client.get('/users/1/public-key'),
    client.get('/users/2/public-key'),
    client.get('/users/3/public-key'),
    client.get('/users/4/public-key'),
    client.get('/users/5/public-key'),
  ]);

  assert.equal(refreshCallCount, 1, 'Concurrent 401s must trigger exactly ONE refresh rotation');
  assert.equal(expiredNotifications, 0);
  assert.equal(results.length, 5);
  assert.ok(results.every((r) => r.data.ok === true));
  assert.equal(await storage.getAccessToken(), 'fresh-access');
  assert.equal(await storage.getRefreshToken(), 'refresh-v2');
  assert.equal(await storage.getPrivateKey(), 'priv-key-preserved');
  assert.ok(seenAuthHeaders.includes('Bearer expired-access'));
  assert.ok(seenAuthHeaders.includes('Bearer fresh-access'));
});

test('API client wipes SecureStore and triggers onSessionExpired once when refresh fails', async () => {
  const { createSecureSessionStorage } = await import('@/auth/secureStorage');
  const { createApiClient } = await import('@/services/api/client');

  const adapterStore = createMemorySecureStoreAdapter();
  const storage = createSecureSessionStorage(adapterStore);
  await storage.saveSession({
    accessToken: 'expired-access',
    refreshToken: 'revoked-refresh',
    privateKey: 'priv-key-must-be-wiped',
  });

  let refreshCallCount = 0;
  let expiredNotifications = 0;

  const failingAdapter = async (config) => {
    if (config.url === '/auth/refresh') {
      refreshCallCount += 1;
      await new Promise((r) => setTimeout(r, 15));
    }
    const error = new Error('Unauthorized');
    error.isAxiosError = true;
    error.config = config;
    error.response = {
      status: 401,
      statusText: 'Unauthorized',
      headers: {},
      config,
      data: { detail: 'Token is blacklisted' },
    };
    throw error;
  };

  const client = createApiClient({
    baseURL: 'https://10.0.2.2/api',
    storage,
    adapter: failingAdapter,
    onSessionExpired: () => {
      expiredNotifications += 1;
    },
  });

  const settled = await Promise.allSettled([
    client.get('/users/1/public-key'),
    client.get('/users/2/public-key'),
    client.get('/users/3/public-key'),
  ]);

  assert.ok(settled.every((item) => item.status === 'rejected'));
  assert.equal(refreshCallCount, 1);
  assert.equal(expiredNotifications, 1);
  assert.equal(await storage.hasCompleteSession(), false);
  assert.equal(await storage.getPrivateKey(), null);
});

test('localAuditLogger enforces strict no-leak rules and flushes to SQLCipher adapter', async () => {
  const { createLocalAuditLogger, createSqlCipherAuditAdapter } = await import('@/audit/localAudit');
  const logger = createLocalAuditLogger();

  await logger.log('REGISTER', { actorEmail: 'Alice@Example.COM', details: { user_id: 1 } });
  await logger.log('KEY_DECRYPTED', { actorEmail: 'alice@example.com' });
  await logger.log('LOGIN_SUCCESS', { actorEmail: 'alice@example.com' });

  await assert.rejects(
    () => logger.log('LOGIN_FAILED', { details: { auth_secret: 'leaked' } }),
    /Refusing to log sensitive key/,
  );

  // Mock expo-sqlite SQLCipher executor
  const rows = [];
  let schemaCreated = false;
  const mockDb = {
    async execAsync(sql) {
      if (sql.includes('CREATE TABLE IF NOT EXISTS local_audit_log')) {
        schemaCreated = true;
      }
    },
    async runAsync(sql, params = []) {
      if (sql.startsWith('INSERT INTO local_audit_log')) {
        rows.push({
          id: params[0],
          action: params[1],
          timestamp: params[2],
          actor_email: params[3],
          details_json: params[4],
        });
      }
    },
    async getAllAsync(_sql, params = []) {
      const limit = params[0] ?? 100;
      return [...rows].reverse().slice(0, limit);
    },
  };

  await logger.setAdapter(createSqlCipherAuditAdapter(mockDb), { flushExisting: true });
  assert.equal(schemaCreated, true);
  assert.equal(rows.length, 3);

  await logger.log('LOGOUT', { actorEmail: 'alice@example.com' });
  const persisted = await logger.getEntries(10);
  assert.equal(persisted.length, 4);
  assert.equal(persisted[0].action, 'LOGOUT');
  assert.equal(persisted[3].actorEmail, 'alice@example.com');
});

test('client-side password strength and form validation enforce min 10 chars and feedback', async () => {
  const {
    evaluatePasswordStrength,
    validateRegisterPassword,
    validateConfirmPassword,
    validateEmailInput,
    validateUsernameInput,
  } = await import('@/pages/auth/validation');

  assert.equal(validateEmailInput('bad-email'), 'Enter a valid email address.');
  assert.equal(validateEmailInput(' alice@example.com '), null);
  assert.equal(validateUsernameInput('a'), 'Username must be at least 2 characters.');
  assert.equal(validateUsernameInput('alice_01'), null);

  assert.equal(evaluatePasswordStrength('Short1!').isAcceptable, false);
  assert.notEqual(validateRegisterPassword('Short1!'), null);
  assert.equal(evaluatePasswordStrength('alllowercase').isAcceptable, false);
  assert.equal(evaluatePasswordStrength('CorrectHorse42!').isAcceptable, true);
  assert.equal(validateRegisterPassword('CorrectHorse42!'), null);
  assert.equal(validateConfirmPassword('CorrectHorse42!', 'Mismatch'), 'Passwords do not match.');
  assert.equal(validateConfirmPassword('CorrectHorse42!', 'CorrectHorse42!'), null);
});

test('withCaddyNetworkSecurityConfig gracefully no-ops when cert is missing and configures Android when present', async () => {
  const pluginPath = path.join(PROJECT_ROOT, 'plugins', 'withCaddyNetworkSecurityConfig.js');
  const withCaddy = module.createRequire(import.meta.url)(pluginPath);

  // Missing cert -> safe no-op
  const baseConfig = { name: 'test', slug: 'test', _internal: { projectRoot: PROJECT_ROOT } };
  const noopResult = withCaddy(baseConfig, { certPath: './certs/nonexistent-caddy.crt' });
  assert.equal(noopResult, baseConfig);

  // Present cert -> attaches mods (verify dangerous mod writes xml + raw cert)
  const tmpRoot = fs.mkdtempSync(path.join(PROJECT_ROOT, '.tmp-caddy-plugin-'));
  try {
    const certDir = path.join(tmpRoot, 'certs');
    const androidRoot = path.join(tmpRoot, 'android');
    fs.mkdirSync(certDir, { recursive: true });
    fs.mkdirSync(androidRoot, { recursive: true });
    fs.writeFileSync(
      path.join(certDir, 'caddy-root.crt'),
      '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n',
      'utf8',
    );

    const configured = withCaddy(
      { name: 'test', slug: 'test', _internal: { projectRoot: tmpRoot } },
      { certPath: './certs/caddy-root.crt' },
    );
    assert.ok(configured.mods?.android?.manifest, 'manifest mod must be registered');
    assert.ok(configured.mods?.android?.dangerous, 'dangerous mod must be registered');

    const manifestOut = await configured.mods.android.manifest({
      modResults: { manifest: { application: [{ $: { 'android:name': '.MainApplication' } }] } },
      modRequest: { projectRoot: tmpRoot, platformProjectRoot: androidRoot },
    });
    assert.equal(
      manifestOut.modResults.manifest.application[0].$['android:networkSecurityConfig'],
      '@xml/network_security_config',
    );

    await configured.mods.android.dangerous({
      modResults: {},
      modRequest: { projectRoot: tmpRoot, platformProjectRoot: androidRoot },
    });

    const xmlFile = path.join(
      androidRoot,
      'app',
      'src',
      'main',
      'res',
      'xml',
      'network_security_config.xml',
    );
    const rawCert = path.join(androidRoot, 'app', 'src', 'main', 'res', 'raw', 'caddy_root.crt');
    assert.equal(fs.existsSync(xmlFile), true);
    assert.equal(fs.existsSync(rawCert), true);
    const xmlContent = fs.readFileSync(xmlFile, 'utf8');
    assert.match(xmlContent, /@raw\/caddy_root/);
    assert.match(xmlContent, /cleartextTrafficPermitted="false"/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('E2EE task crypto contract: X encrypts task -> wraps TaskKey for Y -> Y decrypts & branches/rewraps for Z and T', async () => {
  const sodiumMod = await import('libsodium-wrappers-sumo');
  const sodium = sodiumMod.default;
  await sodium.ready;

  const {
    deriveAuthAndBackupKeys,
    generateAndEncryptKeyPair,
    decryptPrivateKeyBackup,
    wipeKeyMaterial,
  } = await import('@/crypto/authCrypto');
  const {
    generateTaskKey,
    encryptTaskContent,
    decryptTaskContent,
    wrapTaskKeyForRecipient,
    unwrapTaskKey,
    rewrapTaskKeyForRecipients,
  } = await import('@/crypto/taskCrypto');

  // Onboard X, Y, Z, T, and unauthorized Eve via authCrypto
  async function onboard(email, password) {
    const derived = await deriveAuthAndBackupKeys(email, password, sodium);
    const kp = await generateAndEncryptKeyPair(derived.backupKey, sodium);
    // Simulate login backup decryption for Y/Z/T
    const unlockedPriv = await decryptPrivateKeyBackup(
      kp.encryptedPrivateKey,
      kp.privateKeyNonce,
      derived.backupKey,
      kp.publicKey,
      sodium,
    );
    wipeKeyMaterial(derived.backupKey);
    return { publicKey: kp.publicKey, privateKey: unlockedPriv };
  }

  const [userX, userY, userZ, userT, userEve] = await Promise.all([
    onboard('x@example.com', 'UserX-StrongPass-1!'),
    onboard('y@example.com', 'UserY-StrongPass-2!'),
    onboard('z@example.com', 'UserZ-StrongPass-3!'),
    onboard('t@example.com', 'UserT-StrongPass-4!'),
    onboard('eve@example.com', 'UserEve-StrongPass-5!'),
  ]);

  // 1. User X encrypts task content with fresh 256-bit taskKey
  const taskKey = await generateTaskKey(sodium);
  const original = {
    title: 'Rotate Production Keys',
    description: 'Zero-knowledge description: never sent in plaintext to Django.',
  };
  const encryptedTask = await encryptTaskContent(original, taskKey, sodium);
  assertStrictStandardBase64Bytes(encryptedTask.nonce, 24, 'Task.nonce');
  assert.equal(encryptedTask.nonce.length, 32, 'Task.nonce must fit CharField(max_length=32)');
  assert.match(encryptedTask.ciphertext, STANDARD_BASE64_RE);
  assert.ok(!encryptedTask.ciphertext.includes('Rotate'), 'Ciphertext must not leak plaintext');

  // 2. User X wraps TaskKey for self (X) and initial assignee (Y)
  const wrappedForY = await wrapTaskKeyForRecipient(
    taskKey,
    userY.publicKey,
    userX.privateKey,
    sodium,
  );
  assertStrictStandardBase64Bytes(wrappedForY.encrypted_key, 48, 'TaskKey.encrypted_key');
  assertStrictStandardBase64Bytes(wrappedForY.key_nonce, 24, 'TaskKey.key_nonce');
  assert.equal(wrappedForY.encrypted_key.length, 64, 'TaskKey.encrypted_key must fit CharField(max_length=64)');
  assert.equal(wrappedForY.key_nonce.length, 32, 'TaskKey.key_nonce must fit CharField(max_length=32)');
  wipeKeyMaterial(taskKey);

  // 3. User Y unwraps TaskKey (using X's public_key as wrapped_by) and reads plaintext
  const yTaskKey = await unwrapTaskKey(
    wrappedForY.encrypted_key,
    wrappedForY.key_nonce,
    userX.publicKey,
    userY.privateKey,
    sodium,
  );
  const yPlaintext = await decryptTaskContent(
    encryptedTask.ciphertext,
    encryptedTask.nonce,
    yTaskKey,
    sodium,
  );
  assert.deepEqual(yPlaintext, original);
  wipeKeyMaterial(yTaskKey);

  // 4. User Y delegates/branches to Z and T by rewrapping TaskKey for both recipients
  const rewrapped = await rewrapTaskKeyForRecipients(
    wrappedForY,
    userX.publicKey,
    userY.privateKey,
    [
      { userId: 3, publicKey: userZ.publicKey },
      { userId: 4, publicKey: userT.publicKey },
    ],
    sodium,
  );
  assert.equal(rewrapped.length, 2);
  assert.notEqual(rewrapped[0].key_nonce, rewrapped[1].key_nonce, 'Each recipient must get a fresh nonce');

  // Both Z and T unwrap using Y's public_key (wrapped_by) and decrypt identical plaintext
  for (const [entry, recipient] of [
    [rewrapped[0], userZ],
    [rewrapped[1], userT],
  ]) {
    assertStrictStandardBase64Bytes(entry.encrypted_key, 48, 'rewrapped encrypted_key');
    assertStrictStandardBase64Bytes(entry.key_nonce, 24, 'rewrapped key_nonce');
    const unwrapped = await unwrapTaskKey(
      entry.encrypted_key,
      entry.key_nonce,
      userY.publicKey,
      recipient.privateKey,
      sodium,
    );
    const decrypted = await decryptTaskContent(
      encryptedTask.ciphertext,
      encryptedTask.nonce,
      unwrapped,
      sodium,
    );
    assert.deepEqual(decrypted, original);
    wipeKeyMaterial(unwrapped);
  }

  // 5. Unauthorized Eve cannot unwrap Y's or Z's TaskKey
  await assert.rejects(() =>
    unwrapTaskKey(
      wrappedForY.encrypted_key,
      wrappedForY.key_nonce,
      userX.publicKey,
      userEve.privateKey,
      sodium,
    ),
  );

  // 6. Tampered task ciphertext fails Poly1305 authentication
  const rawCipher = Buffer.from(encryptedTask.ciphertext, 'base64');
  rawCipher[0] ^= 0xff;
  const tamperedB64 = rawCipher.toString('base64');
  const zKeyCheck = await unwrapTaskKey(
    rewrapped[0].encrypted_key,
    rewrapped[0].key_nonce,
    userY.publicKey,
    userZ.privateKey,
    sodium,
  );
  await assert.rejects(() =>
    decryptTaskContent(tamperedB64, encryptedTask.nonce, zKeyCheck, sodium),
  );
  wipeKeyMaterial(zKeyCheck);
});

test('tasks and teams Redux state reset cleanly on logout / clearAuthSession / session expiry', async () => {
  const { combineReducers, configureStore } = await import('@reduxjs/toolkit');
  const { authReducer, clearAuthSession, setAuthSession } = await import('@/store/auth/auth.slice');
  const { handleSessionExpiredThunk } = await import('@/store/auth/auth.thunks');
  const {
    clearTasks,
    selectAllTasks,
    selectTasksLoadStatus,
    tasksReducer,
    taskUpserted,
  } = await import('@/store/tasks/tasks.slice');
  const { selectAllTeams, teamsReducer } = await import('@/store/teams/teams.slice');
  const { selectCurrentUser, setUser, userReducer } = await import('@/store/user/user.slice');

  const testStore = configureStore({
    reducer: combineReducers({
      auth: authReducer,
      user: userReducer,
      tasks: tasksReducer,
      teams: teamsReducer,
    }),
  });

  const sampleTask = {
    id: 101,
    title: 'User A Private Task',
    description: 'Decrypted confidential notes belonging only to User A',
    priority: 'high',
    status: 'in-progress',
    teamId: 1,
    teamName: 'Security',
    owner: { id: 1, username: 'alice' },
    participants: [{ id: 1, username: 'alice' }],
    startDate: '2026-12-04',
    endDate: '2026-12-05',
  };

  // Seed User A session & decrypted task in memory
  testStore.dispatch(
    setAuthSession({
      id: 1,
      email: 'alice@example.com',
      username: 'alice',
      role: 'user',
      rank: 2,
      team: { id: 1, name: 'Security' },
      mustChangePassword: false,
      publicKey: 'pubA',
    }),
  );
  testStore.dispatch(
    setUser({
      id: 1,
      email: 'alice@example.com',
      username: 'alice',
      publicKey: 'pubA',
      role: 'user',
      rank: 2,
      mustChangePassword: false,
      imageUrl: '',
      team: { id: 1, name: 'Security' },
      teamId: 1,
    }),
  );
  testStore.dispatch(taskUpserted(sampleTask));
  assert.equal(selectAllTasks(testStore.getState()).length, 1);

  // Explicit clearTasks resets entities & metadata
  testStore.dispatch(clearTasks());
  assert.equal(selectAllTasks(testStore.getState()).length, 0);
  assert.equal(selectTasksLoadStatus(testStore.getState()), 'idle');

  // Re-seed task, then verify dispatching clearAuthSession alone wipes tasks via extraReducers
  testStore.dispatch(taskUpserted(sampleTask));
  assert.equal(selectAllTasks(testStore.getState()).length, 1);
  testStore.dispatch(clearAuthSession());
  assert.equal(selectAllTasks(testStore.getState()).length, 0);
  assert.equal(selectAllTeams(testStore.getState()).length, 0);
  assert.deepEqual(testStore.getState().tasks.pendingUpdates, {});

  // Re-seed full state and verify handleSessionExpiredThunk wipes auth, user, tasks, teams
  testStore.dispatch(
    setAuthSession({
      id: 1,
      email: 'alice@example.com',
      username: 'alice',
      role: 'user',
      rank: 2,
      team: { id: 1, name: 'Security' },
      mustChangePassword: false,
      publicKey: 'pubA',
    }),
  );
  testStore.dispatch(
    setUser({
      id: 1,
      email: 'alice@example.com',
      username: 'alice',
      publicKey: 'pubA',
      role: 'user',
      rank: 2,
      mustChangePassword: false,
      imageUrl: '',
      team: { id: 1, name: 'Security' },
      teamId: 1,
    }),
  );
  testStore.dispatch(taskUpserted(sampleTask));
  testStore.dispatch(handleSessionExpiredThunk());

  assert.equal(testStore.getState().auth.isAuthenticated, false);
  assert.equal(selectCurrentUser(testStore.getState()), null);
  assert.equal(selectAllTasks(testStore.getState()).length, 0);
  assert.equal(selectAllTeams(testStore.getState()).length, 0);
});

test('openEncryptedLocalDb generates 64-hex SecureStore key, runs PRAGMA key + cipher_version, and persists audit logs', async () => {
  const { createLocalAuditLogger } = await import('@/audit/localAudit');
  const { openEncryptedLocalDb, SQLCIPHER_KEY_STORAGE_KEY } = await import(
    '@/db/encryptedLocalDb'
  );

  const secureStore = createMemorySecureStoreAdapter();
  const auditLogger = createLocalAuditLogger();
  await auditLogger.log('REGISTER', { actorEmail: 'Alice@Example.COM', details: { user_id: 1 } });

  const executedSql = [];
  const rows = [];
  const createMockDb = (cipherVersion) => ({
    async execAsync(sql) {
      executedSql.push(sql.trim());
    },
    async getFirstAsync(sql) {
      executedSql.push(sql.trim());
      if (sql.includes('PRAGMA cipher_version')) {
        return cipherVersion ? { cipher_version: cipherVersion } : null;
      }
      return null;
    },
    async runAsync(sql, params = []) {
      if (sql.startsWith('INSERT INTO local_audit_log')) {
        rows.push({
          id: params[0],
          action: params[1],
          timestamp: params[2],
          actor_email: params[3],
          details_json: params[4],
        });
      }
    },
    async getAllAsync(_sql, params = []) {
      const limit = params[0] ?? 100;
      return [...rows].reverse().slice(0, limit);
    },
  });

  const errors = [];
  const result = await openEncryptedLocalDb({
    secureStore,
    auditLogger,
    generateHexKey: async () => 'a1b2c3d4'.repeat(8),
    openDatabaseAsync: async () => createMockDb('4.6.1 community'),
    logger: { warn: () => {}, error: (msg) => errors.push(msg) },
  });

  const savedKey = secureStore.map.get(SQLCIPHER_KEY_STORAGE_KEY);
  assert.equal(savedKey, 'a1b2c3d4'.repeat(8));
  assert.equal(result.isSqlCipherActive, true);
  assert.equal(result.cipherVersion, '4.6.1 community');
  assert.equal(errors.length, 0);
  assert.equal(executedSql[0], `PRAGMA key = "x'${savedKey}'";`);
  assert.equal(executedSql[1], 'PRAGMA cipher_version;');
  assert.equal(executedSql[2], 'PRAGMA journal_mode = WAL;');
  assert.equal(rows.length, 1, 'Pre-boot buffered audit entry must flush to SQLCipher DB');

  await auditLogger.log('LOGIN_SUCCESS', { actorEmail: 'alice@example.com' });
  assert.equal(rows.length, 2);

  // Subsequent open reuses existing SecureStore key and logs error if SQLCipher is missing
  let regenerated = false;
  const fallbackErrors = [];
  const fallbackResult = await openEncryptedLocalDb({
    secureStore,
    auditLogger: createLocalAuditLogger(),
    generateHexKey: async () => {
      regenerated = true;
      return 'ffffffff'.repeat(8);
    },
    openDatabaseAsync: async () => createMockDb(null),
    logger: { warn: () => {}, error: (msg) => fallbackErrors.push(msg) },
  });
  assert.equal(regenerated, false, 'Existing SQLCipher key in SecureStore must be reused');
  assert.equal(fallbackResult.isSqlCipherActive, false);
  assert.equal(fallbackResult.cipherVersion, null);
  assert.equal(fallbackErrors.length, 1);
  assert.match(fallbackErrors[0], /SQLCipher is NOT active/);
});

test('deriveProvisioningAuthSecret matches Django seed_admin PyNaCl parity vector byte-for-byte', async () => {
  const sodiumMod = await import('libsodium-wrappers-sumo');
  const sodium = sodiumMod.default;
  await sodium.ready;

  const { deriveProvisioningAuthSecret, generateTemporaryPassword } = await import(
    '@/crypto/authCrypto'
  );
  const { validateRegisterPassword } = await import('@/pages/auth/validation');

  const provisioned = await deriveProvisioningAuthSecret(
    '  Admin@Example.COM ',
    'TempAdminPass2026!',
    sodium,
  );
  assert.equal(provisioned.normalizedEmail, 'admin@example.com');
  assertStrictStandardBase64Bytes(provisioned.authSecret, 32, 'provisioned auth_secret');
  assert.equal(
    provisioned.authSecret,
    'b1ZIsKA+MxbRduEKQtTV6smt6i+CAUrq5bco0O7Rt+Q=',
    'Frontend auth_secret must match backend PyNaCl seed_admin derivation byte-for-byte',
  );

  // Generated temporary passwords must pass strength checks
  const tempPw = await generateTemporaryPassword(14, sodium);
  assert.equal(tempPw.length, 14);
  assert.equal(validateRegisterPassword(tempPw), null);
});

test('reencryptPrivateKeyForPasswordChange preserves X25519 keys so older TaskKeys stay decryptable', async () => {
  const sodiumMod = await import('libsodium-wrappers-sumo');
  const sodium = sodiumMod.default;
  await sodium.ready;

  const {
    decryptPrivateKeyBackup,
    deriveAuthAndBackupKeys,
    generateAndEncryptKeyPair,
    reencryptPrivateKeyForPasswordChange,
    wipeKeyMaterial,
  } = await import('@/crypto/authCrypto');
  const {
    decryptTaskContent,
    encryptTaskContent,
    generateTaskKey,
    unwrapTaskKey,
    wrapTaskKeyForRecipient,
  } = await import('@/crypto/taskCrypto');

  const email = 'alice@example.com';
  const oldPassword = 'OldStrongPassword-2026!';
  const newPassword = 'NewStrongPassword-2027!';

  // 1. Alice completes initial setup with oldPassword and gets an X25519 key pair.
  const oldDerived = await deriveAuthAndBackupKeys(email, oldPassword, sodium);
  const aliceKeyPair = await generateAndEncryptKeyPair(oldDerived.backupKey, sodium);

  // 2. Bob creates an encrypted task and wraps its TaskKey for Alice BEFORE her password change.
  const bobDerived = await deriveAuthAndBackupKeys('bob@example.com', 'BobStrongPass-2026!', sodium);
  const bobKeyPair = await generateAndEncryptKeyPair(bobDerived.backupKey, sodium);
  wipeKeyMaterial(bobDerived.backupKey);

  const taskKey = await generateTaskKey(sodium);
  const originalTask = {
    title: 'Pre-Password-Change Secret Task',
    description: 'Must remain decryptable after Alice changes her password!',
  };
  const encryptedTask = await encryptTaskContent(originalTask, taskKey, sodium);
  const wrappedForAlice = await wrapTaskKeyForRecipient(
    taskKey,
    aliceKeyPair.publicKey,
    bobKeyPair.privateKey,
    sodium,
  );
  wipeKeyMaterial(taskKey);

  // 3. Alice changes her password from Profile without rotating her X25519 key pair.
  const changePayload = await reencryptPrivateKeyForPasswordChange(
    email,
    oldPassword,
    newPassword,
    aliceKeyPair.privateKey,
    aliceKeyPair.publicKey,
    sodium,
  );

  assertStrictStandardBase64Bytes(changePayload.current_auth_secret, 32, 'current_auth_secret');
  assertStrictStandardBase64Bytes(changePayload.new_auth_secret, 32, 'new_auth_secret');
  assertStrictStandardBase64Bytes(changePayload.encrypted_private_key, 48, 're-encrypted private_key');
  assertStrictStandardBase64Bytes(changePayload.private_key_nonce, 24, 'new private_key_nonce');
  assert.equal(changePayload.current_auth_secret, oldDerived.authSecret);
  assert.notEqual(changePayload.new_auth_secret, changePayload.current_auth_secret);
  assert.notEqual(changePayload.private_key_nonce, aliceKeyPair.privateKeyNonce);

  // 4. Old backupKey can no longer decrypt the re-encrypted private key backup.
  await assert.rejects(() =>
    decryptPrivateKeyBackup(
      changePayload.encrypted_private_key,
      changePayload.private_key_nonce,
      oldDerived.backupKey,
      aliceKeyPair.publicKey,
      sodium,
    ),
  );
  wipeKeyMaterial(oldDerived.backupKey);

  // 5. New device login with newPassword decrypts the EXACT SAME private key.
  const newDerived = await deriveAuthAndBackupKeys(email, newPassword, sodium);
  assert.equal(newDerived.authSecret, changePayload.new_auth_secret);
  const recoveredPrivateKey = await decryptPrivateKeyBackup(
    changePayload.encrypted_private_key,
    changePayload.private_key_nonce,
    newDerived.backupKey,
    aliceKeyPair.publicKey,
    sodium,
  );
  wipeKeyMaterial(newDerived.backupKey);
  assert.equal(
    recoveredPrivateKey,
    aliceKeyPair.privateKey,
    'Password change must preserve the exact X25519 private key',
  );

  // 6. Using the recovered private key, Alice unwraps the OLDER TaskKey and reads the task!
  const unwrappedTaskKey = await unwrapTaskKey(
    wrappedForAlice.encrypted_key,
    wrappedForAlice.key_nonce,
    bobKeyPair.publicKey,
    recoveredPrivateKey,
    sodium,
  );
  const decryptedTask = await decryptTaskContent(
    encryptedTask.ciphertext,
    encryptedTask.nonce,
    unwrappedTaskKey,
    sodium,
  );
  wipeKeyMaterial(unwrappedTaskKey);
  assert.deepEqual(decryptedTask, originalTask);
});

test('secureSessionStorage.saveTokensOnly clears stale private key for first-login setup flow', async () => {
  const { createSecureSessionStorage } = await import('@/auth/secureStorage');
  const adapter = createMemorySecureStoreAdapter();
  const storage = createSecureSessionStorage(adapter);

  await storage.saveSession({
    accessToken: 'prev-acc',
    refreshToken: 'prev-ref',
    privateKey: 'stale-priv-key',
  });
  assert.equal(await storage.hasCompleteSession(), true);

  await storage.saveTokensOnly({
    accessToken: 'setup-acc',
    refreshToken: 'setup-ref',
  });
  assert.equal(await storage.hasTokens(), true);
  assert.equal(await storage.hasCompleteSession(), false);
  assert.equal(await storage.getAccessToken(), 'setup-acc');
  assert.equal(await storage.getRefreshToken(), 'setup-ref');
  assert.equal(await storage.getPrivateKey(), null);
});
