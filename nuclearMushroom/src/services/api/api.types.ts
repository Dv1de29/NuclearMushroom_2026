/**
 * Response shapes exactly as the Django API sends them (snake_case fields).
 * Convert to the app's own types in the service file or the caller, not in components.
 */

/** `GET /health/` */
export interface HealthApiResponse {
  status: 'ok';
}

/**
 * `GET /user/` — the signed-in user's profile. `role` and `image_url` are `''` until set.
 * `team` is the id of the team the user's new tasks go to, `null` if they're in none.
 */
export interface UserApiResponse {
  id: number;
  username: string;
  email: string;
  public_key: string;
  role: string;
  image_url: string;
  team: number | null;
}

/** Someone on a task, inside `TaskApiResponse`. */
export interface TaskPersonApiResponse {
  id: number;
  username: string;
  image_url: string | null;
}

/** One task, in `GET /tasks/`. */
export interface TaskApiResponse {
  id: number;
  title: string;
  description: string;
  priority: 'high' | 'medium' | 'low';
  status: 'todo' | 'in-progress' | 'in-review' | 'done';
  team_name: string;
  owner: TaskPersonApiResponse;
  participants: TaskPersonApiResponse[];
  /** First and last day, ISO dates like `2026-08-25`, both included. Equal for a one-day task. */
  start_date: string;
  end_date: string;
}

/** `PATCH /tasks/<id>/` body: only the fields being changed. */
/**
 * `PATCH /tasks/<id>/`: only what changes, at least one field. A new title or
 * description is sent only encrypted, as a fresh `ciphertext` + `nonce` pair.
 */
export interface UpdateTaskApiRequest {
  ciphertext?: string;
  nonce?: string;
  start_date?: string;
  end_date?: string;
  priority?: TaskApiResponse['priority'];
  status?: TaskApiResponse['status'];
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

/** `POST /task/delegate/` body: hand the current user's place on a task to these people. */
export interface DelegateTaskApiRequest {
  task_id: number;
  user_ids: number[];
}

/** User summary returned by `POST /auth/register` and `POST /auth/login`. */
export interface AuthUserApiResponse {
  id: number;
  email: string;
  username: string;
  public_key: string;
}

/** Request payload for `POST /auth/register`. */
export interface RegisterRequestPayload {
  email: string;
  username: string;
  auth_secret: string;
  public_key: string;
  encrypted_private_key: string;
  private_key_nonce: string;
}

/** `201 Created` response from `POST /auth/register`. */
export interface RegisterApiResponse {
  access: string;
  refresh: string;
  user: AuthUserApiResponse;
}

/** Request payload for `POST /auth/login`. */
export interface LoginRequestPayload {
  email: string;
  auth_secret: string;
}

/** `200 OK` response from `POST /auth/login`. */
export interface LoginApiResponse {
  access: string;
  refresh: string;
  user: AuthUserApiResponse;
  public_key: string;
  encrypted_private_key: string;
  private_key_nonce: string;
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
}

/** Team membership role matching `backend/api/models.py` (`TeamMembership.Role`). */
export type TeamRoleApi = 'owner' | 'member';

/** Task assignment state matching `backend/api/models.py` (`TaskAssignment.State`). */
export type TaskAssignmentStateApi = 'received' | 'working' | 'delegated';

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
  public_key: string;
  role: TeamRoleApi;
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
  assigned_by: number;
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
export interface NotificationApiResponse {
  id: number;
  user: number;
  task: number;
  type: NotificationTypeApi;
  actor: number | null;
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
  public_key: string;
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
