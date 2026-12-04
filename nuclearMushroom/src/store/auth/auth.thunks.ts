import { localAuditLogger } from '@/audit/localAudit';
import { secureSessionStorage } from '@/auth/secureStorage';
import {
  decryptPrivateKeyBackup,
  deriveAuthAndBackupKeys,
  generateAndEncryptKeyPair,
  wipeKeyMaterial,
} from '@/crypto/authCrypto';
import { ApiError } from '@/services/api/api-error';
import type { AuthUserApiResponse } from '@/services/api/api.types';
import { unregisterForPushAsync } from '@/notifications/push';
import { loginAccount, logoutAccount, registerAccount } from '@/services/api/auth.api';
import type { AppThunk } from '@/store';
import { fetchTasks } from '@/store/tasks/tasks.thunks';
import { teamsCleared } from '@/store/teams/teams.slice';
import { fetchTeams } from '@/store/teams/teams.thunks';
import { clearUser, setUser } from '@/store/user/user.slice';
import { fetchUser } from '@/store/user/user.thunks';

import { type AuthUser, clearAuthSession, setAuthSession } from './auth.slice';

export interface RegisterCredentials {
  email: string;
  username: string;
  password: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

function toAuthUser(apiUser: AuthUserApiResponse): AuthUser {
  return {
    id: apiUser.id,
    email: apiUser.email,
    username: apiUser.username,
    publicKey: apiUser.public_key,
  };
}

/** Yields a tick so React paints loading spinners before synchronous Argon2id runs. */
function yieldForUiPaint(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function formatAuthError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.isNetworkError) {
      return 'Unable to reach the server. Check your connection and try again.';
    }
    if (error.status === 429) {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (error.status === 401) {
      return 'Invalid email or password.';
    }
    if (error.data && typeof error.data === 'object') {
      const data = error.data as Record<string, unknown>;
      if (typeof data.detail === 'string' && data.detail.trim()) {
        return data.detail;
      }
      for (const value of Object.values(data)) {
        if (Array.isArray(value) && typeof value[0] === 'string') {
          return value[0];
        }
        if (typeof value === 'string' && value.trim()) {
          return value;
        }
      }
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Rehydrates auth state on app startup strictly by checking `expo-secure-store`.
 * Only non-sensitive profile metadata is restored into Redux.
 */
export const hydrateAuthSession = (): AppThunk<Promise<boolean>> => async (dispatch, getState) => {
  try {
    const hasSession = await secureSessionStorage.hasCompleteSession();
    if (!hasSession) {
      await secureSessionStorage.clearSession();
      dispatch(clearAuthSession());
      dispatch(clearUser());
      dispatch(teamsCleared());
      return false;
    }

    const savedProfile = getState().user.currentUser;
    const hydratedAuthUser: AuthUser | null =
      savedProfile &&
      typeof savedProfile.id === 'number' &&
      savedProfile.email &&
      savedProfile.username &&
      savedProfile.publicKey
        ? {
            id: savedProfile.id,
            email: savedProfile.email,
            username: savedProfile.username,
            publicKey: savedProfile.publicKey,
          }
        : null;

    dispatch(setAuthSession(hydratedAuthUser));
    return true;
  } catch {
    dispatch(clearAuthSession());
    dispatch(clearUser());
    dispatch(teamsCleared());
    return false;
  }
};

/**
 * Registers a human account with client-side Argon2id derivation, X25519 key pair
 * generation, and XChaCha20-Poly1305 encrypted private-key backup.
 *
 * Uses a plain Redux thunk (not `createAsyncThunk`) so raw passwords are never
 * serialized into Redux action metadata.
 */
export const registerUserThunk =
  ({ email, username, password }: RegisterCredentials): AppThunk<Promise<AuthUser>> =>
  async (dispatch) => {
    await yieldForUiPaint();

    const derived = await deriveAuthAndBackupKeys(email, password);
    try {
      const keyPair = await generateAndEncryptKeyPair(derived.backupKey);
      const response = await registerAccount({
        email: derived.normalizedEmail,
        username: username.trim(),
        auth_secret: derived.authSecret,
        public_key: keyPair.publicKey,
        encrypted_private_key: keyPair.encryptedPrivateKey,
        private_key_nonce: keyPair.privateKeyNonce,
      });

      await secureSessionStorage.saveSession({
        accessToken: response.access,
        refreshToken: response.refresh,
        privateKey: keyPair.privateKey,
      });

      const authUser = toAuthUser(response.user);
      await localAuditLogger.log('REGISTER', {
        actorEmail: authUser.email,
        details: { user_id: authUser.id },
      });

      dispatch(setAuthSession(authUser));
      dispatch(
        setUser({
          id: authUser.id,
          email: authUser.email,
          username: authUser.username,
          publicKey: authUser.publicKey,
          // Filled in by `fetchUser` (`GET /user/`) right after.
          role: '',
          imageUrl: '',
          teamId: null,
        }),
      );
      void dispatch(fetchUser());
      void dispatch(fetchTeams());
      void dispatch(fetchTasks());
      return authUser;
    } catch (error) {
      throw new Error(formatAuthError(error, 'Could not create account. Please try again.'));
    } finally {
      wipeKeyMaterial(derived.backupKey);
    }
  };

/**
 * Authenticates via client-derived `auth_secret`, decrypts and verifies the X25519
 * private-key backup using `backup_key`, and stores tokens + private key strictly
 * in `expo-secure-store`.
 */
export const loginUserThunk =
  ({ email, password }: LoginCredentials): AppThunk<Promise<AuthUser>> =>
  async (dispatch) => {
    await yieldForUiPaint();

    const derived = await deriveAuthAndBackupKeys(email, password);
    try {
      const response = await loginAccount({
        email: derived.normalizedEmail,
        auth_secret: derived.authSecret,
      });

      let decryptedPrivateKey: string;
      try {
        decryptedPrivateKey = await decryptPrivateKeyBackup(
          response.encrypted_private_key,
          response.private_key_nonce,
          derived.backupKey,
          response.public_key,
        );
      } catch {
        await localAuditLogger.log('LOGIN_FAILED', {
          actorEmail: derived.normalizedEmail,
          details: { reason: 'key_backup_verification_failed' },
        });
        throw new Error('Could not verify your encrypted key backup. Please check your credentials.');
      }

      const authUser = toAuthUser(response.user);
      await localAuditLogger.log('KEY_DECRYPTED', {
        actorEmail: authUser.email,
        details: { user_id: authUser.id },
      });

      await secureSessionStorage.saveSession({
        accessToken: response.access,
        refreshToken: response.refresh,
        privateKey: decryptedPrivateKey,
      });

      await localAuditLogger.log('LOGIN_SUCCESS', {
        actorEmail: authUser.email,
        details: { user_id: authUser.id },
      });

      dispatch(setAuthSession(authUser));
      dispatch(
        setUser({
          id: authUser.id,
          email: authUser.email,
          username: authUser.username,
          publicKey: authUser.publicKey,
          // Filled in by `fetchUser` (`GET /user/`) right after.
          role: '',
          imageUrl: '',
          teamId: null,
        }),
      );
      void dispatch(fetchUser());
      void dispatch(fetchTeams());
      void dispatch(fetchTasks());
      return authUser;
    } catch (error) {
      if (error instanceof ApiError) {
        await localAuditLogger.log('LOGIN_FAILED', {
          actorEmail: derived.normalizedEmail,
          details: { status: error.status },
        });
      }
      throw new Error(formatAuthError(error, 'Invalid email or password.'));
    } finally {
      wipeKeyMaterial(derived.backupKey);
    }
  };

/**
 * Revokes the refresh token on the server (best-effort), wipes all tokens and
 * the X25519 private key from `expo-secure-store`, and returns the app to Login.
 */
export const logoutUserThunk = (): AppThunk<Promise<void>> => async (dispatch, getState) => {
  const actorEmail =
    getState().auth.user?.email ?? getState().user.currentUser?.email ?? undefined;
  // While the session still works: stop this phone getting the user's notifications.
  await unregisterForPushAsync();
  const refreshToken = await secureSessionStorage.getRefreshToken();

  if (refreshToken) {
    try {
      await logoutAccount({ refresh: refreshToken });
    } catch {
      // Always complete local logout & key wipe even if offline or already revoked.
    }
  }

  await secureSessionStorage.clearSession();
  await localAuditLogger.log('LOGOUT', { actorEmail });
  dispatch(clearAuthSession());
  dispatch(clearUser());
  dispatch(teamsCleared());
};

/** Resets auth state when background token refresh fails and SecureStore is wiped. */
export const handleSessionExpiredThunk = (): AppThunk => (dispatch) => {
  dispatch(clearAuthSession());
  dispatch(clearUser());
  dispatch(teamsCleared());
};
