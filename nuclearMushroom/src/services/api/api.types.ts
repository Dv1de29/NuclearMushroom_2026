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
  username: string;
  email: string;
  role: string;
  image_url: string;
}
