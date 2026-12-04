import { createAsyncThunk } from '@reduxjs/toolkit';

import {
  addTeamMember as postTeamMember,
  createTeam as postTeam,
  getTeams,
  toTeam,
} from '@/services/api/teams.api';
import type { TeamMemberLookup } from '@/types/team';

/** Loads the signed-in user's teams into the `teams` slice, replacing what was there. */
export const fetchTeams = createAsyncThunk('teams/fetchTeams', async () =>
  (await getTeams()).map(toTeam),
);

/**
 * Creates a team and adds it to the slice.
 * Unwrap it to wait for the result: `await dispatch(createTeam('Design')).unwrap()`.
 */
export const createTeam = createAsyncThunk('teams/createTeam', async (name: string) =>
  toTeam(await postTeam(name)),
);

/** Adds someone to a team (owners only) and stores the updated team. */
export const addTeamMember = createAsyncThunk(
  'teams/addTeamMember',
  async ({ teamId, who }: { teamId: number; who: TeamMemberLookup }) =>
    toTeam(await postTeamMember(teamId, who)),
);
