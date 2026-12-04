import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { UserRole, UserTeamSummary } from '@/store/user/user.slice';
import { fetchUser } from '@/store/user/user.thunks';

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
  role: UserRole;
  rank: number;
  team: UserTeamSummary | null;
  mustChangePassword: boolean;
  publicKey: string | null;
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
  extraReducers: (builder) => {
    builder.addCase(fetchUser.fulfilled, (state, action) => {
      if (!state.isAuthenticated) return;
      state.user = {
        id: action.payload.id,
        email: action.payload.email,
        username: action.payload.username,
        role: action.payload.role,
        rank: action.payload.rank,
        team: action.payload.team,
        mustChangePassword: action.payload.mustChangePassword,
        publicKey: action.payload.publicKey ?? null,
      };
    });
  },
  selectors: {
    selectIsAuthenticated: (state) => state.isAuthenticated,
    selectIsAuthHydrated: (state) => state.isHydrated,
    selectAuthUser: (state) => state.user,
    selectMustChangePassword: (state) => Boolean(state.user?.mustChangePassword),
    selectAuthRole: (state): UserRole | null => state.user?.role ?? null,
  },
});

export const { setAuthSession, clearAuthSession, setAuthHydrated } = authSlice.actions;
export const {
  selectIsAuthenticated,
  selectIsAuthHydrated,
  selectAuthUser,
  selectMustChangePassword,
  selectAuthRole,
} = authSlice.selectors;
export const authReducer = authSlice.reducer;
