import { createAsyncThunk } from '@reduxjs/toolkit';

import { apiErrorMessage } from '@/services/api/api-error';
import {
  createTask as postTask,
  delegateTask as postDelegateTask,
  getTask,
  getTasks,
  updateTask as patchTask,
} from '@/services/api/tasks.api';
import type { RootState } from '@/store';
import type { NewTask, Task, TaskChanges, TaskPerson } from '@/types/task';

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
  ({ id, changes }: { id: number; changes: TaskChanges }) => patchTask(id, changes),
);

/**
 * Creates an encrypted task and adds it to the `tasks` slice once the server returns it.
 * The server puts it in the user's team. The readers' public keys come from the store:
 * the user's own, and each assignee's from that team's member list.
 * Unwrap it to wait for the result: `await dispatch(createTask(newTask)).unwrap()`.
 */
export const createTask = createAsyncThunk<
  Awaited<ReturnType<typeof postTask>>,
  NewTask,
  { state: RootState }
>('tasks/createTask', async (task, { getState }) => {
  const state = getState();
  const me = state.user.currentUser;
  if (!me?.publicKey) throw new Error('Your public key is missing; sign in again.');
  const team = me.teamId == null ? undefined : state.teams.entities[me.teamId];
  if (!team) throw new Error("Your team isn't loaded.");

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
 * Hands the current user's place on a task to `people` (from the delegate list, so they
 * carry public keys) and puts the updated task in the `tasks` slice.
 * Unwrap it to wait: `await dispatch(delegateTask(...)).unwrap()`; on failure it throws a
 * message to show (the server's reason when it gives one).
 */
export const delegateTask = createAsyncThunk<
  Task,
  { taskId: number; people: TaskPerson[] },
  { rejectValue: string }
>('tasks/delegateTask', async ({ taskId, people }, { rejectWithValue }) => {
  try {
    const recipients = people.map((person) => {
      if (!person.publicKey) throw new Error(`${person.username} has no public key yet.`);
      return { userId: person.id, publicKey: person.publicKey };
    });
    return await postDelegateTask(taskId, recipients);
  } catch (error) {
    if (__DEV__) console.warn('[tasks] delegateTask failed:', error);
    return rejectWithValue(apiErrorMessage(error, 'Could not delegate the task. Try again.'));
  }
});
