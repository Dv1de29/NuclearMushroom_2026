import type { UserApiResponse } from '../api.types';

/** Fake `GET /user/` response, in the backend's shape. */
export const MOCK_USER: UserApiResponse = {
  id: 'me',
  username: 'Alex Morgan',
  email: 'alex.morgan@example.com',
  role: 'UX/UI Designer',
  image_url: 'https://i.pravatar.cc/300?img=12',
};
