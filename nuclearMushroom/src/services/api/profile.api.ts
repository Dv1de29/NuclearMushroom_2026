import type { User } from '@/store/user/user.slice';

import type { UserApiResponse } from './api.types';
import { getRequest } from './client';
import { MOCK_USER } from './mocks/user.mock';
import { withMock } from './mocks/with-mock';

/**
 * Fetches the current user.
 *
 * No login yet, so the backend decides who "current" is. Once bearer tokens
 * exist, the token sent by `client.ts` identifies the user.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const getUser = (): Promise<UserApiResponse> =>
  withMock(MOCK_USER, () => getRequest<UserApiResponse>('/user/'));

/** Converts the backend's user to the app's `User` (as stored in Redux). */
export const toUser = (response: UserApiResponse): User => ({
  id: response.id,
  username: response.username,
  email: response.email,
  role: response.role,
  imageUrl: response.image_url,
});
