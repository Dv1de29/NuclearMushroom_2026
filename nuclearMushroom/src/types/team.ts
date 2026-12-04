/**
 * 1 is the highest priority (owner), then 2 team lead, 3–6 member 1–4. You can
 * delegate to anyone whose number is the same as yours or bigger.
 */
export type TeamRole = 1 | 2 | 3 | 4 | 5 | 6;

export interface TeamMember {
  /** User id (Django primary key). */
  id: number;
  username: string;
  email: string;
  /** X25519 public key (Standard Base64), or `null` if the user has not activated E2EE setup yet. */
  publicKey: string | null;
  /** Numeric hierarchy rank (1 = highest seniority). */
  rank?: number;
  /** Global account role (`'admin' | 'user'`). */
  userRole?: 'admin' | 'user';
  /** Whether the user has completed E2EE key setup. */
  hasE2eeKeys?: boolean;
  role: TeamRole;
  /** What to show for `role`, e.g. "Team lead" (from the server). */
  roleLabel: string;
  /** ISO date-time. */
  joinedAt: string;
}

/** A user group. Tasks belong to one. */
export interface Team {
  id: number;
  name: string;
  /** User id of whoever created it. */
  createdBy: number;
  createdAt: string;
  /** Oldest member first. */
  members: TeamMember[];
}

/** Who to add to a team: by email or by username. */
/** Who to add to a team, and as what (default 3, member 1; owners can't be added this way). */
export type TeamMemberLookup = ({ email: string } | { username: string }) & {
  role?: Exclude<TeamRole, 1>;
};
