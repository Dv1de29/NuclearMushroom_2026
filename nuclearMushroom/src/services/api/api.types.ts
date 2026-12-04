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
  id: string;
  username: string;
  email: string;
  role: string;
  image_url: string;
}

/** Someone on a task, inside `TaskApiResponse`. */
export interface TaskPersonApiResponse {
  id: string;
  username: string;
  image_url: string | null;
}

/** One task, in `GET /tasks/`. */
export interface TaskApiResponse {
  id: string;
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
  task_id: string;
  user_ids: string[];
}
