import { localAuditLogger } from '@/audit/localAudit';
import { secureSessionStorage } from '@/auth/secureStorage';
import {
  decryptPrivateKeyBackup,
  deriveAuthAndBackupKeys,
  generateAndEncryptKeyPair,
  reencryptPrivateKeyForPasswordChange,
  wipeKeyMaterial,
} from '@/crypto/authCrypto';
import { ApiError } from '@/services/api/api-error';
import type { AuthUserApiResponse } from '@/services/api/api.types';
import { unregisterForPushAsync } from '@/notifications/push';
import {
  changePassword,
  completeAccountSetup,
  loginAccount,
  logoutAccount,
} from '@/services/api/auth.api';
import { getUser, toUser } from '@/services/api/profile.api';
import type { AppThunk } from '@/store';
import { clearTasks } from '@/store/tasks/tasks.slice';
import { fetchTasks } from '@/store/tasks/tasks.thunks';
import { teamsCleared } from '@/store/teams/teams.slice';
import { fetchTeams } from '@/store/teams/teams.thunks';
import { clearUser, setUser, type User, type UserRole } from '@/store/user/user.slice';
import { fetchUser } from '@/store/user/user.thunks';

import { type AuthUser, clearAuthSession, setAuthSession } from './auth.slice';

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface PasswordUpdateCredentials {
  currentPassword: string;
  newPassword: string;
}

export interface HydrateAuthResult {
  isAuthenticated: boolean;
  mustChangePassword: boolean;
  role: UserRole | null;
}

/** Converts the backend auth user payload (snake_case) into the Redux `AuthUser` shape. */
function toAuthUser(apiUser: AuthUserApiResponse): AuthUser {
  return {
    id: apiUser.id,
    email: apiUser.email,
    username: apiUser.username,
    role: apiUser.role,
    rank: apiUser.rank,
    team: apiUser.team,
    mustChangePassword: apiUser.must_change_password,
    publicKey: apiUser.public_key,
  };
}

/** Projects an `AuthUser` into the persisted `User` profile slice shape. */
function toUserFromAuthUser(authUser: AuthUser, existingImageUrl = ''): User {
  return {
    id: authUser.id,
    email: authUser.email,
    username: authUser.username,
    publicKey: authUser.publicKey,
    role: authUser.role,
    rank: authUser.rank,
    mustChangePassword: authUser.mustChangePassword,
    imageUrl: existingImageUrl,
    team: authUser.team,
    teamId: authUser.team?.id ?? null,
  };
}

/** Clears auth, user profile, decrypted tasks, and teams from Redux on logout or session expiry. */
function wipeReduxSession(dispatch: Parameters<AppThunk>[0]): void {
  dispatch(clearAuthSession());
  dispatch(clearUser());
  dispatch(clearTasks());
  dispatch(teamsCleared());
}

/** Yields a tick so React paints loading spinners before synchronous Argon2id runs. */
function yieldForUiPaint(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Maps API/network auth errors to concise user-facing error strings without leaking internals. */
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
 * Rehydrates auth state on app startup strictly by verifying `expo-secure-store`
 * and syncing authoritative role/rank/setup flags from `GET /user/` (falling back
 * to persisted non-sensitive profile metadata only if offline).
 */
export const hydrateAuthSession =
  (): AppThunk<Promise<HydrateAuthResult>> => async (dispatch, getState) => {
    try {
      const { accessToken, refreshToken, privateKey } =
        await secureSessionStorage.loadSession();

      if (!accessToken || !refreshToken) {
        await secureSessionStorage.clearSession();
        wipeReduxSession(dispatch);
        return { isAuthenticated: false, mustChangePassword: false, role: null };
      }

      try {
        const freshProfile = toUser(await getUser());
        if (!freshProfile.mustChangePassword && !privateKey) {
          // Activated account must have its decrypted private key in SecureStore.
          await secureSessionStorage.clearSession();
          wipeReduxSession(dispatch);
          return { isAuthenticated: false, mustChangePassword: false, role: null };
        }

        const authUser: AuthUser = {
          id: freshProfile.id,
          email: freshProfile.email,
          username: freshProfile.username,
          role: freshProfile.role,
          rank: freshProfile.rank,
          team: freshProfile.team,
          mustChangePassword: freshProfile.mustChangePassword,
          publicKey: freshProfile.publicKey ?? null,
        };
        dispatch(setUser(freshProfile));
        dispatch(setAuthSession(authUser));
        return {
          isAuthenticated: true,
          mustChangePassword: authUser.mustChangePassword,
          role: authUser.role,
        };
      } catch (profileError) {
        const savedProfile = getState().user.currentUser;
        const isOfflineError =
          profileError instanceof ApiError && profileError.isNetworkError;

        if (
          !isOfflineError ||
          !savedProfile ||
          typeof savedProfile.id !== 'number' ||
          !savedProfile.email ||
          !savedProfile.username
        ) {
          await secureSessionStorage.clearSession();
          wipeReduxSession(dispatch);
          return { isAuthenticated: false, mustChangePassword: false, role: null };
        }

        const savedMustChange = Boolean(savedProfile.mustChangePassword);
        if (!savedMustChange && !privateKey) {
          await secureSessionStorage.clearSession();
          wipeReduxSession(dispatch);
          return { isAuthenticated: false, mustChangePassword: false, role: null };
        }

        const role: UserRole = savedProfile.role === 'admin' ? 'admin' : 'user';
        const hydratedAuthUser: AuthUser = {
          id: savedProfile.id,
          email: savedProfile.email,
          username: savedProfile.username,
          role,
          rank: typeof savedProfile.rank === 'number' && savedProfile.rank >= 1 ? savedProfile.rank : 1,
          team: savedProfile.team ?? null,
          mustChangePassword: savedMustChange,
          publicKey: savedProfile.publicKey ?? null,
        };
        dispatch(setAuthSession(hydratedAuthUser));
        return {
          isAuthenticated: true,
          mustChangePassword: hydratedAuthUser.mustChangePassword,
          role: hydratedAuthUser.role,
        };
      }
    } catch {
      await secureSessionStorage.clearSession();
      wipeReduxSession(dispatch);
      return { isAuthenticated: false, mustChangePassword: false, role: null };
    }
  };

/**
 * Authenticates via client-derived `auth_secret`.
 * - If `must_change_password === true` (first login on an admin-provisioned shell account):
 *   saves tokens only and routes immediately into the mandatory `(setup)` flow without
 *   decrypting any private key backup.
 * - Otherwise decrypts and verifies the X25519 private-key backup using `backup_key`
 *   and stores tokens + private key strictly in `expo-secure-store`.
 *
 * Uses a plain Redux thunk (not `createAsyncThunk`) so raw passwords are never
 * serialized into Redux action metadata.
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

      const authUser = toAuthUser(response.user);

      if (authUser.mustChangePassword) {
        await secureSessionStorage.saveTokensOnly({
          accessToken: response.access,
          refreshToken: response.refresh,
        });

        await localAuditLogger.log('LOGIN_SUCCESS', {
          actorEmail: authUser.email,
          details: { user_id: authUser.id, setup_required: true },
        });

        dispatch(setAuthSession(authUser));
        dispatch(setUser(toUserFromAuthUser(authUser)));
        return authUser;
      }

      if (
        !response.encrypted_private_key ||
        !response.private_key_nonce ||
        !response.public_key
      ) {
        await localAuditLogger.log('LOGIN_FAILED', {
          actorEmail: derived.normalizedEmail,
          details: { reason: 'missing_key_backup' },
        });
        throw new Error('Your account E2EE key backup is missing. Contact an administrator.');
      }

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
        throw new Error(
          'Could not verify your encrypted key backup. Please check your credentials.',
        );
      }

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
        details: { user_id: authUser.id, role: authUser.role },
      });

      dispatch(setAuthSession(authUser));
      dispatch(setUser(toUserFromAuthUser(authUser)));
      void dispatch(fetchUser());
      if (authUser.role === 'user') {
        void dispatch(fetchTeams());
        void dispatch(fetchTasks());
      }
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
 * Completes first-login activation for an admin-provisioned account:
 * 1. Derives `current_auth_secret` from the temporary password.
 * 2. Derives `(new_backup_key, new_auth_secret)` from the permanent password.
 * 3. Generates a brand-new X25519 key pair on-device and encrypts the private key
 *    under `new_backup_key`.
 * 4. Calls `POST /auth/complete-setup`, persists `{ access, refresh, privateKey }` in
 *    `expo-secure-store`, and activates the user/admin tabs.
 */
export const completeAccountSetupThunk =
  ({ currentPassword, newPassword }: PasswordUpdateCredentials): AppThunk<Promise<AuthUser>> =>
  async (dispatch, getState) => {
    const email =
      getState().auth.user?.email ?? getState().user.currentUser?.email ?? '';
    if (!email) {
      throw new Error('Missing account email. Please sign in again.');
    }

    await yieldForUiPaint();

    const currentDerived = await deriveAuthAndBackupKeys(email, currentPassword);
    let newDerived: Awaited<ReturnType<typeof deriveAuthAndBackupKeys>> | null = null;
    try {
      newDerived = await deriveAuthAndBackupKeys(email, newPassword);
      const keyPair = await generateAndEncryptKeyPair(newDerived.backupKey);

      const response = await completeAccountSetup({
        current_auth_secret: currentDerived.authSecret,
        new_auth_secret: newDerived.authSecret,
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
      await localAuditLogger.log('KEY_DECRYPTED', {
        actorEmail: authUser.email,
        details: { user_id: authUser.id, source: 'complete_setup' },
      });
      await localAuditLogger.log('ACCOUNT_ACTIVATED', {
        actorEmail: authUser.email,
        details: { user_id: authUser.id, role: authUser.role },
      });

      const existingImageUrl = getState().user.currentUser?.imageUrl ?? '';
      dispatch(setAuthSession(authUser));
      dispatch(setUser(toUserFromAuthUser(authUser, existingImageUrl)));
      void dispatch(fetchUser());
      if (authUser.role === 'user') {
        void dispatch(fetchTeams());
        void dispatch(fetchTasks());
      }
      return authUser;
    } catch (error) {
      throw new Error(formatAuthError(error, 'Could not complete account setup.'));
    } finally {
      wipeKeyMaterial(currentDerived.backupKey);
      wipeKeyMaterial(newDerived?.backupKey);
    }
  };

/**
 * Changes the authenticated user's password post-activation without rotating their
 * X25519 key pair: re-encrypts the existing private key from `expo-secure-store` under
 * the new password's `backup_key` with a fresh 24-byte nonce so all existing `TaskKey`
 * rows remain decryptable.
 */
export const changePasswordThunk =
  ({ currentPassword, newPassword }: PasswordUpdateCredentials): AppThunk<Promise<AuthUser>> =>
  async (dispatch, getState) => {
    const state = getState();
    const email = state.auth.user?.email ?? state.user.currentUser?.email ?? '';
    const expectedPublicKey =
      state.auth.user?.publicKey ?? state.user.currentUser?.publicKey ?? '';
    if (!email || !expectedPublicKey) {
      throw new Error('Account key metadata is unavailable. Please sign in again.');
    }

    const storedPrivateKey = await secureSessionStorage.getPrivateKey();
    if (!storedPrivateKey) {
      throw new Error('Local private key is missing from secure storage. Please sign in again.');
    }

    await yieldForUiPaint();

    try {
      const payload = await reencryptPrivateKeyForPasswordChange(
        email,
        currentPassword,
        newPassword,
        storedPrivateKey,
        expectedPublicKey,
      );

      const response = await changePassword(payload);

      // Update ONLY the rotated JWT tokens; the X25519 private key stays identical!
      await secureSessionStorage.updateTokens({
        accessToken: response.access,
        refreshToken: response.refresh,
      });

      const authUser = toAuthUser(response.user);
      await localAuditLogger.log('PASSWORD_CHANGED', {
        actorEmail: authUser.email,
        details: { user_id: authUser.id },
      });

      const existingImageUrl = state.user.currentUser?.imageUrl ?? '';
      dispatch(setAuthSession(authUser));
      dispatch(setUser(toUserFromAuthUser(authUser, existingImageUrl)));
      return authUser;
    } catch (error) {
      throw new Error(formatAuthError(error, 'Could not update your password.'));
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
  wipeReduxSession(dispatch);
};

/** Resets auth state when background token refresh fails and SecureStore is wiped. */
export const handleSessionExpiredThunk = (): AppThunk => (dispatch) => {
  wipeReduxSession(dispatch);
};
