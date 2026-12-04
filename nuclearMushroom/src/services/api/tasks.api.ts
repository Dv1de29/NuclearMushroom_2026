import type { NewTask, Task, TaskChanges, TaskPerson } from '@/types/task';

import type {
  CreateTaskApiRequest,
  DelegateTaskApiRequest,
  TaskApiResponse,
  TaskPersonApiResponse,
  UpdateTaskApiRequest,
} from './api.types';
import { getRequest, patchRequest, postRequest } from './client';
import {
  createMockTask,
  delegateMockTask,
  getMockTask,
  MOCK_TASKS,
  patchMockTask,
} from './mocks/tasks.mock';
import { withMock } from './mocks/with-mock';

/**
 * Fetches every task the current user can see.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const getTasks = (): Promise<TaskApiResponse[]> =>
  withMock(MOCK_TASKS, () => getRequest<TaskApiResponse[]>('/tasks/'));

/**
 * Fetches one task, e.g. to refresh it after something changed it on the server.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const getTask = (taskId: number): Promise<TaskApiResponse> =>
  withMock(
    () => getMockTask(taskId),
    () => getRequest<TaskApiResponse>(`/tasks/${taskId}/`),
  );

/**
 * Hands the current user's place on a task to other people: the server adds them as
 * participants and removes the current user. Refetch the task afterwards.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const delegateTask = (taskId: number, userIds: number[]): Promise<void> => {
  const request: DelegateTaskApiRequest = { task_id: taskId, user_ids: userIds };
  return withMock(
    () => delegateMockTask(request),
    () => postRequest<void, DelegateTaskApiRequest>('/task/delegate/', request),
  );
};

/**
 * Creates a task owned by the current user and resolves to it, with its new id.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const createTask = (request: CreateTaskApiRequest): Promise<TaskApiResponse> =>
  withMock(
    () => createMockTask(request),
    () => postRequest<TaskApiResponse, CreateTaskApiRequest>('/tasks/', request),
  );

/**
 * Changes some fields of a task and resolves to the whole updated task.
 *
 * Mocked in development until the backend has this endpoint (see `USE_API_MOCKS`).
 */
export const updateTask = (
  taskId: number,
  changes: UpdateTaskApiRequest,
): Promise<TaskApiResponse> =>
  withMock(
    () => patchMockTask(taskId, changes),
    () =>
      patchRequest<TaskApiResponse, UpdateTaskApiRequest>(
        `/tasks/${taskId}/`,
        changes,
      ),
  );

/** Converts the backend's person (owner, participant, user) to the app's `TaskPerson`. */
export const toTaskPerson = (person: TaskPersonApiResponse): TaskPerson => ({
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

/** Converts the app's task changes to the backend's `PATCH` body (snake_case, only what's set). */
export const toUpdateTaskRequest = (
  changes: TaskChanges,
): UpdateTaskApiRequest => {
  const request: UpdateTaskApiRequest = {
    title: changes.title,
    description: changes.description,
    priority: changes.priority,
    status: changes.status,
    progress: changes.progress,
    team_name: changes.teamName,
    start_date: changes.startDate,
    end_date: changes.endDate,
  };
  // Drop the fields not being changed, so they aren't sent as null.
  return Object.fromEntries(
    Object.entries(request).filter(([, value]) => value !== undefined),
  ) as UpdateTaskApiRequest;
};

/** Converts the app's new task to the backend's `POST` body. */
export const toCreateTaskRequest = (task: NewTask): CreateTaskApiRequest => ({
  title: task.title,
  description: task.description,
  priority: task.priority,
  status: task.status,
  team_name: task.teamName,
  start_date: task.startDate,
  end_date: task.endDate,
});
