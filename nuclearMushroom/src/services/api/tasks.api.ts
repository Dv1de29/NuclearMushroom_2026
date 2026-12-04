import { secureSessionStorage } from '@/auth/secureStorage';
import { wipeKeyMaterial } from '@/crypto/authCrypto';
import {
  decryptTaskContent,
  encryptTaskContent,
  generateTaskKey,
  type RecipientPublicKey,
  type TaskPlaintextContent,
  unwrapTaskKey,
  wrapTaskKeyForRecipient,
} from '@/crypto/taskCrypto';
import type { NewTask, Task, TaskChanges, TaskPerson } from '@/types/task';

import type {
  CreateTaskApiRequest,
  DelegateTaskApiRequest,
  EncryptedTaskApiResponse,
  TaskApiResponse,
  TaskDetailApiResponse,
  TaskListApiResponse,
  TaskPersonApiResponse,
  TaskUserApiResponse,
  UpdateTaskApiRequest,
} from './api.types';
import { getRequest, patchRequest, postRequest } from './client';
import { delegateMockTask, patchMockTask } from './mocks/tasks.mock';
import { withMock } from './mocks/with-mock';

/**
 * Fetches every task the signed-in user holds a key for and decrypts their title and
 * description on the phone (the server only has ciphertext).
 */
export const getTasks = async (): Promise<Task[]> => {
  const { tasks, users } = await getRequest<TaskListApiResponse>('/tasks/');
  return decryptTasks(tasks, users);
};

/** Fetches and decrypts one task, e.g. to refresh it after something changed it. */
export const getTask = async (taskId: number): Promise<Task> => {
  const { task, users } = await getRequest<TaskDetailApiResponse>(`/tasks/${taskId}/`);
  const [decrypted] = await decryptTasks([task], users);
  return decrypted;
};

/** Shown in place of the content of a task this device can't open. */
const UNREADABLE_CONTENT: TaskPlaintextContent = {
  title: 'Encrypted task',
  description: "This task couldn't be decrypted on this device.",
};

/**
 * Opens each task: unlocks its key with the user's private key (read once from secure
 * storage), decrypts `{ title, description }`, then wipes the key from memory.
 * A task that fails to open is kept, with placeholder text, so one bad task doesn't
 * hide the rest.
 */
async function decryptTasks(
  tasks: EncryptedTaskApiResponse[],
  users: TaskUserApiResponse[],
): Promise<Task[]> {
  const privateKey = await secureSessionStorage.getPrivateKey();
  const usersById = new Map(users.map((user) => [user.id, user]));

  const results: Task[] = [];
  for (const task of tasks) {
    results.push(fromEncryptedTask(task, await openTask(task, privateKey), usersById));
  }
  return results;
}

async function openTask(
  task: EncryptedTaskApiResponse,
  privateKey: string | null,
): Promise<TaskPlaintextContent> {
  const key = task.task_key;
  if (!privateKey || !key?.wrapped_by_public_key) return UNREADABLE_CONTENT;

  let taskKey: Uint8Array | null = null;
  try {
    taskKey = await unwrapTaskKey(
      key.encrypted_key,
      key.key_nonce,
      key.wrapped_by_public_key,
      privateKey,
    );
    return await decryptTaskContent(task.ciphertext, task.nonce, taskKey);
  } catch (error) {
    if (__DEV__) console.warn(`[tasks] could not decrypt task ${task.id}:`, error);
    return UNREADABLE_CONTENT;
  } finally {
    wipeKeyMaterial(taskKey);
  }
}

/** Builds the app's `Task` from the backend's record, its decrypted content and the users. */
function fromEncryptedTask(
  task: EncryptedTaskApiResponse,
  content: TaskPlaintextContent,
  usersById: Map<number, TaskUserApiResponse>,
): Task {
  const person = (id: number): TaskPerson => {
    const user = usersById.get(id);
    return {
      id,
      username: user?.username ?? 'Unknown user',
      imageUrl: user?.image_url || undefined,
    };
  };

  return {
    id: task.id,
    title: content.title,
    description: content.description,
    priority: task.priority,
    status: task.status,
    teamId: task.team,
    teamName: task.team_name ?? '',
    owner: person(task.created_by),
    // Everyone currently holding the task: links not handed on to someone else.
    participants: (task.assignments ?? [])
      .filter((link) => link.state !== 'delegated')
      .map((link) => person(link.assignee)),
    startDate: task.start_date,
    endDate: task.end_date,
  };
}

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
 * Creates a task, end-to-end encrypted, and resolves to it (with its new id).
 *
 * On the phone: a fresh random task key encrypts `{ title, description }`, then that
 * key is locked for each reader with their public key and the user's private key.
 * Only the ciphertext and the locked keys are sent; the task key is wiped after.
 *
 * `readers` must be the signed-in user plus every assignee, with their public keys.
 */
export const createTask = async (
  task: NewTask,
  readers: RecipientPublicKey[],
): Promise<Task> => {
  const privateKey = await secureSessionStorage.getPrivateKey();
  if (!privateKey) throw new Error('Missing local private key in secure storage.');

  const taskKey = await generateTaskKey();
  let request: CreateTaskApiRequest;
  try {
    const { ciphertext, nonce } = await encryptTaskContent(
      { title: task.title, description: task.description },
      taskKey,
    );
    const keys = [];
    for (const reader of readers) {
      const locked = await wrapTaskKeyForRecipient(taskKey, reader.publicKey, privateKey);
      keys.push({ user: reader.userId, ...locked });
    }
    request = {
      team: task.teamId,
      ciphertext,
      nonce,
      start_date: task.startDate,
      end_date: task.endDate,
      priority: task.priority,
      status: task.status,
      assignees: task.assigneeIds,
      keys,
    };
  } finally {
    wipeKeyMaterial(taskKey);
  }

  const { task: created, users } = await postRequest<TaskDetailApiResponse, CreateTaskApiRequest>(
    '/tasks/',
    request,
  );
  // Opened like any fetched task, which also proves the round trip worked.
  const [decrypted] = await decryptTasks([created], users);
  return decrypted;
};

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
    team_name: changes.teamName,
    start_date: changes.startDate,
    end_date: changes.endDate,
  };
  // Drop the fields not being changed, so they aren't sent as null.
  return Object.fromEntries(
    Object.entries(request).filter(([, value]) => value !== undefined),
  ) as UpdateTaskApiRequest;
};
