import { createEntityAdapter, createSlice } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { clearAuthSession } from '@/store/auth/auth.slice';
import type { Team } from '@/types/team';

import { addTeamMember, createTeam, fetchTeams } from './teams.thunks';

/** The signed-in user's teams, stored once by id and sorted by name. */
const teamsAdapter = createEntityAdapter<Team>({
  sortComparer: (a, b) => a.name.localeCompare(b.name),
});

export interface TeamsState extends ReturnType<typeof teamsAdapter.getInitialState> {
  /** Where the last `fetchTeams` is. */
  loadStatus: 'idle' | 'loading' | 'succeeded' | 'failed';
}

const initialState: TeamsState = teamsAdapter.getInitialState({ loadStatus: 'idle' });

const teamsSlice = createSlice({
  name: 'teams',
  initialState,
  reducers: {
    /** Forgets every team, e.g. on sign-out. */
    teamsCleared(state) {
      teamsAdapter.removeAll(state);
      state.loadStatus = 'idle';
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(clearAuthSession, (state) => {
        teamsAdapter.removeAll(state);
        state.loadStatus = 'idle';
      })
      .addCase(fetchTeams.pending, (state) => {
        state.loadStatus = 'loading';
      })
      .addCase(fetchTeams.fulfilled, (state, action) => {
        state.loadStatus = 'succeeded';
        teamsAdapter.setAll(state, action.payload);
      })
      // The teams already loaded stay.
      .addCase(fetchTeams.rejected, (state) => {
        state.loadStatus = 'failed';
      })
      .addCase(createTeam.fulfilled, (state, action) => {
        teamsAdapter.addOne(state, action.payload);
      })
      .addCase(addTeamMember.fulfilled, (state, action) => {
        teamsAdapter.upsertOne(state, action.payload);
      });
  },
});

export const { teamsCleared } = teamsSlice.actions;
export const teamsReducer = teamsSlice.reducer;

export const {
  /** Every team, by name. */
  selectAll: selectAllTeams,
  /** One team, or `undefined`: `useAppSelector((state) => selectTeamById(state, id))`. */
  selectById: selectTeamById,
} = teamsAdapter.getSelectors((state: RootState) => state.teams);

export const selectTeamsLoadStatus = (state: RootState) => state.teams.loadStatus;
