/**
 * Response shapes exactly as the Django API sends them (snake_case fields).
 * Convert to the app's own types in the service file or the caller, not in components.
 */

/** `GET /health/` */
export interface HealthApiResponse {
  status: 'ok';
}

/** `GET /user/` — the current user. */
export interface UserApiResponse {
  id: number;
  username: string;
  email: string;
  role: string;
  image_url: string;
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
  /** 0–100. */
  progress: number;
  team_name: string;
  owner: TaskPersonApiResponse;
  participants: TaskPersonApiResponse[];
  /** First and last day, ISO dates like `2026-08-25`, both included. Equal for a one-day task. */
  start_date: string;
  end_date: string;
}

/** `PATCH /tasks/<id>/` body: only the fields being changed. */
export type UpdateTaskApiRequest = Partial<
  Pick<
    TaskApiResponse,
    | 'title'
    | 'description'
    | 'priority'
    | 'status'
    | 'progress'
    | 'team_name'
    | 'start_date'
    | 'end_date'
  >
>;

/** `POST /tasks/` body. The server sets the id, the owner (the current user) and progress 0. */
export type CreateTaskApiRequest = Pick<
  TaskApiResponse,
  'title' | 'description' | 'priority' | 'status' | 'team_name' | 'start_date' | 'end_date'
>;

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
