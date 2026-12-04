export type TeamRole = 'owner' | 'member';

export interface TeamMember {
  /** User id (Django primary key). */
  id: number;
  username: string;
  email: string;
  /** X25519 public key (Standard Base64), to lock task keys for this member. */
  publicKey: string;
  role: TeamRole;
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
export type TeamMemberLookup = { email: string } | { username: string };
