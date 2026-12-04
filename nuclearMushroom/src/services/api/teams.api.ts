import type { Team, TeamMember, TeamMemberLookup } from '@/types/team';

import type { TeamApiResponse, TeamMemberApiResponse } from './api.types';
import { getRequest, postRequest } from './client';

/** `GET /teams/`: the teams the signed-in user belongs to, with their members. */
export const getTeams = (): Promise<TeamApiResponse[]> => getRequest<TeamApiResponse[]>('/teams/');

/** `POST /teams/`: creates a team; the signed-in user becomes its owner. */
export const createTeam = (name: string): Promise<TeamApiResponse> =>
  postRequest<TeamApiResponse, { name: string }>('/teams/', { name });

/**
 * `POST /teams/<id>/members/`: adds someone by email or username. Owners only.
 * Resolves to the updated team.
 */
export const addTeamMember = (teamId: number, who: TeamMemberLookup): Promise<TeamApiResponse> =>
  postRequest<TeamApiResponse, TeamMemberLookup>(`/teams/${teamId}/members/`, who);

const toTeamMember = (member: TeamMemberApiResponse): TeamMember => ({
  id: member.id,
  username: member.username,
  email: member.email,
  publicKey: member.public_key,
  rank: member.rank,
  userRole: member.user_role,
  hasE2eeKeys: member.has_e2ee_keys,
  role: member.role,
  roleLabel: member.role_label,
  joinedAt: member.joined_at,
});

/** Converts the backend's team to the app's `Team` (as stored in Redux). */
export const toTeam = (response: TeamApiResponse): Team => ({
  id: response.id,
  name: response.name,
  createdBy: response.created_by,
  createdAt: response.created_at,
  members: (response.members ?? []).map(toTeamMember),
});
