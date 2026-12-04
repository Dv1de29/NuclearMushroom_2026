import type { User } from '@/store/user/user.slice';

import type { UserApiResponse } from './api.types';
import { getRequest } from './client';

/** Fetches the signed-in user's profile; the access token says who that is. */
export const getUser = (): Promise<UserApiResponse> => getRequest<UserApiResponse>('/user/');

/** Converts the backend's user to the app's `User` (as stored in Redux). */
export const toUser = (response: UserApiResponse): User => ({
  id: response.id,
  username: response.username,
  email: response.email,
  publicKey: response.public_key,
  role: response.role,
  imageUrl: response.image_url,
  teamId: response.team,
});
