import type { TaskPerson } from '@/types/task';

import type { TaskUserApiResponse } from './api.types';
import { getRequest } from './client';

/**
 * Fetches the people the current user can delegate a task to: members of the task's
 * team who never had it. Fails with a 403 when the user can't delegate it (not working
 * on it, or it was already delegated 3 times).
 */
export const getDelegateCandidates = async (taskId: number): Promise<TaskPerson[]> => {
  const people = await getRequest<TaskUserApiResponse[]>('/users/canDelegate/', {
    params: { task_id: taskId },
  });
  return people.map((person) => ({
    id: person.id,
    username: person.username,
    imageUrl: person.image_url || undefined,
    publicKey: person.public_key ?? undefined,
  }));
};
