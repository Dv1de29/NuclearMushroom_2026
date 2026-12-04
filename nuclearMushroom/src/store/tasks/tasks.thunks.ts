import { createAsyncThunk } from '@reduxjs/toolkit';

import {
  createTask as postTask,
  delegateTask as postDelegateTask,
  getTask,
  getTasks,
  toTask,
  toUpdateTaskRequest,
  updateTask as patchTask,
} from '@/services/api/tasks.api';
import type { RootState } from '@/store';
import type { NewTask, TaskChanges } from '@/types/task';

/** Loads every task from the API into the `tasks` slice, replacing what was there. */
export const fetchTasks = createAsyncThunk('tasks/fetchTasks', () => getTasks());

/**
 * Changes some fields of a task and saves them. The change shows right away; if saving
 * fails it's undone (see the `tasks` slice).
 *
 * @example dispatch(updateTask({ id: task.id, changes: { status: 'done' } }))
 */
export const updateTask = createAsyncThunk(
  'tasks/updateTask',
  async ({ id, changes }: { id: number; changes: TaskChanges }) =>
    toTask(await patchTask(id, toUpdateTaskRequest(changes))),
);

/**
 * Creates an encrypted task and adds it to the `tasks` slice once the server returns it.
 * The readers' public keys come from the store: the user's own, and each assignee's
 * from the team's member list.
 * Unwrap it to wait for the result: `await dispatch(createTask(newTask)).unwrap()`.
 */
export const createTask = createAsyncThunk<
  Awaited<ReturnType<typeof postTask>>,
  NewTask,
  { state: RootState }
>('tasks/createTask', async (task, { getState }) => {
  const state = getState();
  const me = state.user.currentUser;
  const team = state.teams.entities[task.teamId];
  if (!me?.publicKey) throw new Error('Your public key is missing; sign in again.');
  if (!team) throw new Error('That team is not loaded.');

  const readers = [{ userId: me.id, publicKey: me.publicKey }];
  for (const assigneeId of task.assigneeIds) {
    const member = team.members.find((m) => m.id === assigneeId);
    if (!member?.publicKey) throw new Error('An assignee has no public key yet.');
    readers.push({ userId: member.id, publicKey: member.publicKey });
  }
  return postTask(task, readers);
});

/** Reloads one task from the API and replaces it in the `tasks` slice. */
export const fetchTask = createAsyncThunk('tasks/fetchTask', (taskId: number) => getTask(taskId));

/**
 * Hands the current user's place on a task to `userIds`, then reloads the task, which
 * now has them as participants instead of the current user.
 * Unwrap it to wait for the result: `await dispatch(delegateTask(...)).unwrap()`.
 */
export const delegateTask = createAsyncThunk(
  'tasks/delegateTask',
  async ({ taskId, userIds }: { taskId: number; userIds: number[] }, { dispatch }) => {
    await postDelegateTask(taskId, userIds);
    // The delegation went through even if this reload fails; the next fetch catches up.
    await dispatch(fetchTask(taskId));
  },
);
