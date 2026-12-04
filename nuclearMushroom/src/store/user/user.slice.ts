import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { fetchUser } from './user.thunks';

export type UserRole = 'admin' | 'user';

export interface UserTeamSummary {
  id: number;
  name: string;
}

/** The signed-in user, as the backend sends it (non-sensitive profile data only). */
export interface User {
  /** Django primary key. Matches `TaskPerson.id`, e.g. to tell if the user is on a task. */
  id: number;
  username: string;
  email: string;
  publicKey?: string | null;
  role: UserRole;
  /** Numeric hierarchy rank (1 = highest seniority). */
  rank: number;
  mustChangePassword: boolean;
  imageUrl: string;
  /** The single team the user belongs to, or `null` if unassigned. */
  team: UserTeamSummary | null;
  /** Mirrors `team?.id ?? null` for compatibility with task creation (`AddTaskPage`). */
  teamId: number | null;
}

export interface UserState {
  /** `null` when nobody is signed in. */
  currentUser: User | null;
}

const initialState: UserState = {
  currentUser: null,
};

const userSlice = createSlice({
  name: 'user',
  initialState,
  reducers: {
    /** Replaces the current user, e.g. after sign-in or a profile fetch. */
    setUser(state, action: PayloadAction<User>) {
      state.currentUser = action.payload;
    },
    /** Changes some fields of the current user. Does nothing if nobody is signed in. */
    updateUser(state, action: PayloadAction<Partial<User>>) {
      if (state.currentUser) {
        Object.assign(state.currentUser, action.payload);
      }
    },
    /** Signs the user out locally. */
    clearUser(state) {
      state.currentUser = null;
    },
  },
  extraReducers: (builder) => {
    // On failure the last saved user stays, so the profile still shows offline.
    builder.addCase(fetchUser.fulfilled, (state, action) => {
      state.currentUser = action.payload;
    });
  },
  selectors: {
    selectCurrentUser: (state) => state.currentUser,
    selectIsSignedIn: (state) => state.currentUser !== null,
  },
});

export const { setUser, updateUser, clearUser } = userSlice.actions;
export const { selectCurrentUser, selectIsSignedIn } = userSlice.selectors;
export const userReducer = userSlice.reducer;
