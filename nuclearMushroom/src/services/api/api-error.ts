import { isAxiosError } from 'axios';

/**
 * The one error every API call rejects with.
 *
 * @example
 * try {
 *   await getHealth();
 * } catch (error) {
 *   if (error instanceof ApiError && error.isNetworkError) showOfflineMessage();
 * }
 */
export class ApiError extends Error {
  constructor(
    /** HTTP status, or `null` when no response arrived (offline, timeout, wrong URL). */
    readonly status: number | null,
    /** Response body (Django REST Framework sends e.g. `{ detail: '...' }`), or the axios message. */
    readonly data: unknown,
    readonly method: string,
    /** Request path without its query string, so tokens in URLs never reach logs. */
    readonly url: string,
  ) {
    super(`${method} ${url} failed${status === null ? ' (no response)' : ` with ${status}`}`);
    this.name = 'ApiError';
  }

  get isNetworkError() {
    return this.status === null;
  }
}

/** Turns whatever axios threw into an `ApiError`. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (isAxiosError(error)) {
    return new ApiError(
      error.response?.status ?? null,
      error.response?.data ?? error.message,
      error.config?.method?.toUpperCase() ?? 'REQUEST',
      error.config?.url?.split('?')[0] ?? '',
    );
  }
  return new ApiError(null, String(error), 'REQUEST', '');
}

/**
 * A message to show for a failed request: the server's own reason when it gives one
 * (`{ detail: '...' }` or the first field error, e.g. "already delegated 3 times"),
 * otherwise `fallback`.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError) || error.status === null || error.status >= 500) {
    return fallback;
  }
  const data = error.data as Record<string, unknown> | null;
  if (typeof data?.detail === 'string') return data.detail;
  for (const value of Object.values(data ?? {})) {
    const first = Array.isArray(value) ? value[0] : value;
    if (typeof first === 'string') return first;
  }
  return fallback;
}
