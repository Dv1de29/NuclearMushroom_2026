import { USE_API_MOCKS } from '../config';

/** Rough network delay, so loading states show up while testing. */
const MOCK_DELAY_MS = 400;

/**
 * Returns `mock` (after a short delay) while `USE_API_MOCKS` is on, otherwise
 * runs the real request. Use it inside a service function:
 *
 * @example
 * export const getUser = () => withMock(MOCK_USER, () => getRequest<UserApiResponse>('/user/'));
 */
export async function withMock<T>(mock: T, request: () => Promise<T>): Promise<T> {
  if (!USE_API_MOCKS) return request();

  await new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS));
  // A fresh copy, like a real response, so callers can't change the shared mock.
  return JSON.parse(JSON.stringify(mock)) as T;
}
