import type { UserApiResponse } from '../api.types';

/**
 * The user the task mocks treat as "me" (owner of new tasks, participant on some).
 * `GET /user/` itself is real now; this only feeds the remaining mocks.
 */
export const MOCK_USER: UserApiResponse = {
  id: 1,
  username: 'Alex Morgan',
  email: 'alex.morgan@example.com',
  public_key: '',
  role: 'UX/UI Designer',
  image_url: 'https://i.pravatar.cc/300?img=12',
  team: null,
};
