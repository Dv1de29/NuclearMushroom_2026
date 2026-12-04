import { secureSessionStorage } from '@/auth/secureStorage';
import { wipeKeyMaterial } from '@/crypto/authCrypto';
import {
  decryptTaskContent,
  encryptTaskContent,
  generateTaskKey,
  rewrapTaskKeyForRecipients,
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
  TaskDetailApiResponse,
  TaskListApiResponse,
  TaskUserApiResponse,
  UpdateTaskApiRequest,
} from './api.types';
import { getRequest, patchRequest, postRequest } from './client';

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

/** Unwraps a task's symmetric key and decrypts `{ title, description }`, falling back to placeholder text on error. */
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
    handoffs: [...(task.assignments ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
      .map((link) => ({
        id: link.id,
        assignee: person(link.assignee),
        assignedBy: link.assigned_by === null ? undefined : person(link.assigned_by),
        parentId: link.parent,
        state: link.state,
        isViaGroup: link.via_team !== null,
        createdAt: link.created_at,
      })),
    delegationCount: task.delegation_count,
    completedBy: task.completed_by === null ? undefined : person(task.completed_by),
    completedAt: task.completed_at ?? undefined,
    startDate: task.start_date,
    endDate: task.end_date,
  };
}

/**
 * Hands the current user's place on a task to other people and resolves to the task
 * as it is now (they're participants, the user isn't).
 *
 * End-to-end: the user's locked copy of the task key is fetched and unlocked on the
 * phone, locked again for each recipient with their public key, and wiped. Only those
 * locked copies are sent. `recipients` must come from `getDelegateCandidates`.
 */
export const delegateTask = async (
  taskId: number,
  recipients: RecipientPublicKey[],
): Promise<Task> => {
  const privateKey = await secureSessionStorage.getPrivateKey();
  if (!privateKey) throw new Error('Missing local private key in secure storage.');

  const { task: current } = await getRequest<TaskDetailApiResponse>(`/tasks/${taskId}/`);
  const myKey = current.task_key;
  if (!myKey?.wrapped_by_public_key) throw new Error('No key for this task on this account.');
  const keys = await rewrapTaskKeyForRecipients(
    myKey,
    myKey.wrapped_by_public_key,
    privateKey,
    recipients,
  );

  const { task, users } = await postRequest<TaskDetailApiResponse, DelegateTaskApiRequest>(
    '/task/delegate/',
    { task_id: taskId, user_ids: recipients.map((r) => r.userId), keys },
  );
  const [decrypted] = await decryptTasks([task], users);
  return decrypted;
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
 * Saves changes to a task and resolves to the whole updated task.
 *
 * Dates, priority and status go as they are. A new title or description is encrypted on
 * the phone: the task's current ciphertext and the user's locked copy of its key are
 * fetched, the key is unlocked, the merged `{ title, description }` is encrypted with it
 * (fresh nonce) and the key is wiped. Readers keep their keys; only the content changes.
 */
export const updateTask = async (taskId: number, changes: TaskChanges): Promise<Task> => {
  const request: UpdateTaskApiRequest = {};
  if (changes.priority !== undefined) request.priority = changes.priority;
  if (changes.status !== undefined) request.status = changes.status;
  if (changes.startDate !== undefined) request.start_date = changes.startDate;
  if (changes.endDate !== undefined) request.end_date = changes.endDate;
  if (changes.title !== undefined || changes.description !== undefined) {
    Object.assign(request, await encryptContentChange(taskId, changes));
  }

  const { task, users } = await patchRequest<TaskDetailApiResponse, UpdateTaskApiRequest>(
    `/tasks/${taskId}/`,
    request,
  );
  const [decrypted] = await decryptTasks([task], users);
  return decrypted;
};

/** Re-encrypts a task's content with its own key, applying a title/description change. */
async function encryptContentChange(
  taskId: number,
  changes: TaskChanges,
): Promise<Pick<UpdateTaskApiRequest, 'ciphertext' | 'nonce'>> {
  const privateKey = await secureSessionStorage.getPrivateKey();
  if (!privateKey) throw new Error('Missing local private key in secure storage.');

  // The server's current copy, so a change made elsewhere to the other field isn't lost.
  const { task } = await getRequest<TaskDetailApiResponse>(`/tasks/${taskId}/`);
  const key = task.task_key;
  if (!key?.wrapped_by_public_key) throw new Error('No key for this task on this account.');

  let taskKey: Uint8Array | null = null;
  try {
    taskKey = await unwrapTaskKey(
      key.encrypted_key,
      key.key_nonce,
      key.wrapped_by_public_key,
      privateKey,
    );
    const current = await decryptTaskContent(task.ciphertext, task.nonce, taskKey);
    return await encryptTaskContent(
      {
        title: changes.title ?? current.title,
        description: changes.description ?? current.description,
      },
      taskKey,
    );
  } finally {
    wipeKeyMaterial(taskKey);
  }
}
