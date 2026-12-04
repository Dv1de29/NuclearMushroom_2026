import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * Non-sensitive identity metadata for the authenticated user.
 *
 * SECURITY: NEVER store access tokens, refresh tokens, passwords, `auth_secret`,
 * `backup_key`, or the decrypted X25519 `private_key` in Redux or MMKV.
 */
export interface AuthUser {
  id: number;
  email: string;
  username: string;
  publicKey: string;
}

export interface AuthState {
  isAuthenticated: boolean;
  isHydrated: boolean;
  user: AuthUser | null;
}

const initialState: AuthState = {
  isAuthenticated: false,
  isHydrated: false,
  user: null,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setAuthSession(state, action: PayloadAction<AuthUser | null>) {
      state.isAuthenticated = true;
      state.isHydrated = true;
      state.user = action.payload;
    },
    clearAuthSession(state) {
      state.isAuthenticated = false;
      state.isHydrated = true;
      state.user = null;
    },
    setAuthHydrated(state, action: PayloadAction<boolean>) {
      state.isHydrated = action.payload;
    },
  },
  selectors: {
    selectIsAuthenticated: (state) => state.isAuthenticated,
    selectIsAuthHydrated: (state) => state.isHydrated,
    selectAuthUser: (state) => state.user,
  },
});

export const { setAuthSession, clearAuthSession, setAuthHydrated } = authSlice.actions;
export const { selectIsAuthenticated, selectIsAuthHydrated, selectAuthUser } =
  authSlice.selectors;
export const authReducer = authSlice.reducer;
