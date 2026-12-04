import type { TaskPerson } from '@/types/task';

import type { TaskPersonApiResponse } from './api.types';
import { getRequest } from './client';
import { getMockDelegateCandidates } from './mocks/tasks.mock';
import { withMock } from './mocks/with-mock';
import { toTaskPerson } from './tasks.api';

/**
 * Fetches the people the current user can delegate a task to.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const getDelegateCandidates = async (taskId: string): Promise<TaskPerson[]> => {
  const people = await withMock(
    () => getMockDelegateCandidates(taskId),
    () =>
      getRequest<TaskPersonApiResponse[]>('/users/canDelegate/', { params: { task_id: taskId } }),
  );
  return people.map(toTaskPerson);
};
