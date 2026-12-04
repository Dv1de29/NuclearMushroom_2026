/** Ranked owner > lead > member; you can delegate to your rank or below. */
export type TeamRole = 'owner' | 'lead' | 'member';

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
/** Who to add to a team, and as what (default member; owners can't be added this way). */
export type TeamMemberLookup = ({ email: string } | { username: string }) & {
  role?: Exclude<TeamRole, 'owner'>;
};
