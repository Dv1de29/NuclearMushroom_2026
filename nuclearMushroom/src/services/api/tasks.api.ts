import type { Task, TaskPerson } from '@/types/task';

import type { TaskApiResponse, TaskPersonApiResponse } from './api.types';
import { getRequest } from './client';
import { MOCK_TASKS } from './mocks/tasks.mock';
import { withMock } from './mocks/with-mock';

/**
 * Fetches every task the current user can see.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const getTasks = (): Promise<TaskApiResponse[]> =>
  withMock(MOCK_TASKS, () => getRequest<TaskApiResponse[]>('/tasks/'));

const toTaskPerson = (person: TaskPersonApiResponse): TaskPerson => ({
  id: person.id,
  username: person.username,
  imageUrl: person.image_url ?? undefined,
});

/** Converts the backend's task to the app's `Task` (as stored in Redux). */
export const toTask = (response: TaskApiResponse): Task => ({
  id: response.id,
  title: response.title,
  description: response.description,
  priority: response.priority,
  status: response.status,
  progress: response.progress,
  teamName: response.team_name,
  owner: toTaskPerson(response.owner),
  participants: response.participants.map(toTaskPerson),
  startDate: response.start_date,
  endDate: response.end_date,
});
