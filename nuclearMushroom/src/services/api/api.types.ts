/**
 * Response shapes exactly as the Django API sends them (snake_case fields).
 * Convert to the app's own types in the service file or the caller, not in components.
 */

/** `GET /health/` */
export interface HealthApiResponse {
  status: 'ok';
}

/** Role values matching `accounts.models.User.Role`. */
export type UserRoleApi = 'admin' | 'user';

/** Compact team summary returned on auth/profile/admin user payloads. */
export interface TeamSummaryApiResponse {
  id: number;
  name: string;
}

/**
 * `GET /user/` — the signed-in user's profile.
 * `team` is `{ id, name } | null`; `team_id` mirrors `team?.id ?? null`.
 */
export interface UserApiResponse {
  id: number;
  username: string;
  email: string;
  public_key: string | null;
  role: UserRoleApi;
  rank: number;
  must_change_password: boolean;
  image_url: string;
  team: TeamSummaryApiResponse | null;
  team_id: number | null;
}

/**
 * `PATCH /tasks/<id>/`: only what changes, at least one field. A new title or
 * description is sent only encrypted, as a fresh `ciphertext` + `nonce` pair.
 */
export interface UpdateTaskApiRequest {
  ciphertext?: string;
  nonce?: string;
  start_date?: string;
  end_date?: string;
  priority?: EncryptedTaskApiResponse['priority'];
  status?: EncryptedTaskApiResponse['status'];
}

/**
 * `POST /tasks/` body. Title and description travel only encrypted (`ciphertext` +
 * `nonce`); `keys` holds the task key locked for you and for each assignee.
 * The server sets the id, the owner (the signed-in user) and the team (the owner's).
 */
export interface CreateTaskApiRequest {
  ciphertext: string;
  nonce: string;
  start_date: string;
  end_date: string;
  priority: 'high' | 'medium' | 'low';
  status: 'todo' | 'in-progress' | 'in-review' | 'done';
  assignees: number[];
  keys: TaskKeyWritePayload[];
}

/**
 * `POST /task/delegate/` body: hand the current user's place on a task to one or more
 * people (`user_ids`) or an entire team (`team_id`).
 * `keys` holds the task key locked by the current user for each target.
 */
export interface DelegateTaskApiRequest {
  task_id: number;
  user_ids?: number[];
  team_id?: number | null;
  keys: TaskKeyWritePayload[];
}

/** User summary returned by `/auth/login`, `/auth/complete-setup`, and `/auth/change-password`. */
export interface AuthUserApiResponse {
  id: number;
  email: string;
  username: string;
  role: UserRoleApi;
  rank: number;
  team: TeamSummaryApiResponse | null;
  must_change_password: boolean;
  public_key: string | null;
}

/** Request payload for `POST /auth/login`. */
export interface LoginRequestPayload {
  email: string;
  auth_secret: string;
}

/** `200 OK` response from `POST /auth/login`. Key fields are `null` while `must_change_password` is `true`. */
export interface LoginApiResponse {
  access: string;
  refresh: string;
  user: AuthUserApiResponse;
  public_key: string | null;
  encrypted_private_key: string | null;
  private_key_nonce: string | null;
}

/** Request payload for `POST /auth/complete-setup`. */
export interface CompleteSetupRequestPayload {
  current_auth_secret: string;
  new_auth_secret: string;
  public_key: string;
  encrypted_private_key: string;
  private_key_nonce: string;
}

/** `200 OK` response from `POST /auth/complete-setup`. */
export interface CompleteSetupApiResponse {
  access: string;
  refresh: string;
  user: AuthUserApiResponse;
}

/** Request payload for `POST /auth/change-password`. Never rotates `public_key`. */
export interface ChangePasswordRequestPayload {
  current_auth_secret: string;
  new_auth_secret: string;
  encrypted_private_key: string;
  private_key_nonce: string;
}

/** `200 OK` response from `POST /auth/change-password`. */
export interface ChangePasswordApiResponse {
  access: string;
  refresh: string;
  user: AuthUserApiResponse;
}

/** Request payload for `POST /auth/refresh`. */
export interface RefreshRequestPayload {
  refresh: string;
}

/** `200 OK` response from `POST /auth/refresh`. */
export interface RefreshApiResponse {
  access: string;
  refresh: string;
}

/** Request payload for `POST /auth/logout`. */
export interface LogoutRequestPayload {
  refresh: string;
}

/** `200 OK` response from `GET /users/<id>/public-key`. */
export interface UserPublicKeyApiResponse {
  id: number;
  username: string;
  public_key: string;
  rank: number;
  role: UserRoleApi;
}

/** Account row returned by `GET/POST /admin/users/` and `PATCH /admin/users/<id>/`. */
export interface AdminUserApiResponse {
  id: number;
  email: string;
  username: string;
  role: UserRoleApi;
  rank: number;
  team: TeamSummaryApiResponse | null;
  must_change_password: boolean;
  has_e2ee_keys: boolean;
  is_active: boolean;
  date_joined: string;
}

/** Request payload for `POST /admin/users/`. */
export interface AdminCreateUserPayload {
  email: string;
  username: string;
  auth_secret: string;
  role: UserRoleApi;
  rank: number;
  team_id?: number | null;
}

/** Request payload for `PATCH /admin/users/<id>/`. */
export interface AdminUpdateUserPayload {
  role?: UserRoleApi;
  rank?: number;
  team_id?: number | null;
}

/**
 * Team membership role matching `backend/api/models.py` (`TeamMembership.Role`):
 * 1 owner (highest), 2 team lead, 3–6 member 1–4. Shown via `role_label`.
 */
export type TeamRoleApi = 1 | 2 | 3 | 4 | 5 | 6;

/** Task assignment state matching `backend/api/models.py` (`TaskAssignment.State`). */
/** `working` while someone holds the task, `delegated` once they've handed it on. */
export type TaskAssignmentStateApi = 'working' | 'delegated';

/** Notification type matching `backend/api/models.py` (`Notification.Type`). */
export type NotificationTypeApi = 'assigned' | 'review-requested' | 'completed';

/** Task activity event matching `backend/api/models.py` (`TaskLog.Event`). */
export type TaskLogEventApi =
  | 'created'
  | 'updated'
  | 'assigned'
  | 'delegated'
  | 'started'
  | 'review-requested'
  | 'completed';

/** Team member summary aligned with `api.models.TeamMembership`. */
export interface TeamMemberApiResponse {
  id: number;
  username: string;
  email: string;
  public_key: string | null;
  rank?: number;
  user_role?: UserRoleApi;
  has_e2ee_keys?: boolean;
  role: TeamRoleApi;
  /** What to show for `role`, e.g. "Team lead". */
  role_label: string;
  joined_at: string;
}

/** Team/group object aligned with `api.models.Team`. */
export interface TeamApiResponse {
  id: number;
  name: string;
  created_by: number;
  created_at: string;
  members?: TeamMemberApiResponse[];
}

/** Per-reader wrapped `TaskKey` payload sent on task creation or delegation. */
export interface TaskKeyWritePayload {
  user: number;
  encrypted_key: string;
  key_nonce: string;
}

/** Per-reader wrapped `TaskKey` returned for decrypting a task. */
export interface TaskKeyApiResponse {
  encrypted_key: string;
  key_nonce: string;
  wrapped_by: number;
  wrapped_by_public_key?: string;
}

/** One node in a task's delegation chain (`api.models.TaskAssignment`). */
export interface TaskAssignmentApiResponse {
  id: number;
  task: number;
  /** `null` on the root: a creator holding a task they kept for themselves. */
  assigned_by: number | null;
  assignee: number;
  via_team: number | null;
  parent: number | null;
  state: TaskAssignmentStateApi;
  created_at: string;
  updated_at: string;
}

/**
 * E2EE task record matching `api.models.Task` (the server never sees plaintext
 * `title` or `description`; decrypt `ciphertext` + `nonce` locally using `task_key`).
 */
export interface EncryptedTaskApiResponse {
  id: number;
  team: number;
  team_name?: string;
  created_by: number;
  ciphertext: string;
  nonce: string;
  start_date: string;
  end_date: string;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in-progress' | 'in-review' | 'done';
  delegation_count: number;
  completed_by: number | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  task_key?: TaskKeyApiResponse;
  assignments?: TaskAssignmentApiResponse[];
}

/** In-app notification aligned with `api.models.Notification` (never contains plaintext task content). */
/**
 * One of my notifications, from `GET /notifications/` (newest first). No task content:
 * the app finds the task by id and shows its decrypted title.
 */
export interface NotificationApiResponse {
  id: number;
  task: number;
  type: NotificationTypeApi;
  /** Who caused it; `null` if that account is gone. */
  actor: { id: number; username: string; image_url: string } | null;
  is_read: boolean;
  created_at: string;
}

/** Task timeline event aligned with `api.models.TaskLog` (never contains plaintext task content). */
export interface TaskLogApiResponse {
  id: number;
  task: number;
  actor: number | null;
  event: TaskLogEventApi;
  target_user: number | null;
  details: Record<string, unknown>;
  created_at: string;
}

/** Someone a task refers to (owner, assignee, key wrapper), in `GET /tasks/` `users`. */
export interface TaskUserApiResponse {
  id: number;
  username: string;
  /** `''` when not set. */
  image_url: string;
  public_key: string | null;
  rank?: number;
  role?: UserRoleApi;
  team?: TeamSummaryApiResponse | null;
  has_e2ee_keys?: boolean;
}

/** `GET /tasks/`: every task the user holds a key for, plus everyone they refer to. */
export interface TaskListApiResponse {
  tasks: EncryptedTaskApiResponse[];
  users: TaskUserApiResponse[];
}

/** `GET /tasks/<id>/`. */
export interface TaskDetailApiResponse {
  task: EncryptedTaskApiResponse;
  users: TaskUserApiResponse[];
}
