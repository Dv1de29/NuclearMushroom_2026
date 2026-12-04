import { USE_API_MOCKS } from '../config';

/** Rough network delay, so loading states show up while testing. */
const MOCK_DELAY_MS = 400;

/**
 * Returns `mock` (after a short delay) while `USE_API_MOCKS` is on, otherwise
 * runs the real request. Use it inside a service function:
 *
 * @example
 * export const getTasks = () => withMock(MOCK_TASKS, () => getRequest<TaskApiResponse[]>('/tasks/'));
 *
 * `mock` can also be a function, run only when mocking: for mocks that compute or change
 * something (like a PATCH). Throwing an `ApiError` in it fakes a failed request.
 */
export async function withMock<T>(mock: T | (() => T), request: () => Promise<T>): Promise<T> {
  if (!USE_API_MOCKS) return request();

  await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
  const value = typeof mock === 'function' ? (mock as () => T)() : mock;
  // Nothing to copy for endpoints without a body (`undefined` isn't valid JSON).
  if (value === undefined) return value;
  // A fresh copy, like a real response, so callers can't change the shared mock.
  return JSON.parse(JSON.stringify(value)) as T;
}
