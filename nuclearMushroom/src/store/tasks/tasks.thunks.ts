import { createAsyncThunk } from '@reduxjs/toolkit';

import {
  createTask as postTask,
  delegateTask as postDelegateTask,
  getTask,
  getTasks,
  toCreateTaskRequest,
  toTask,
  toUpdateTaskRequest,
  updateTask as patchTask,
} from '@/services/api/tasks.api';
import type { NewTask, TaskChanges } from '@/types/task';

/** Loads every task from the API into the `tasks` slice, replacing what was there. */
export const fetchTasks = createAsyncThunk('tasks/fetchTasks', async () =>
  (await getTasks()).map(toTask),
);

/**
 * Changes some fields of a task and saves them. The change shows right away; if saving
 * fails it's undone (see the `tasks` slice).
 *
 * @example dispatch(updateTask({ id: task.id, changes: { status: 'done' } }))
 */
export const updateTask = createAsyncThunk(
  'tasks/updateTask',
  async ({ id, changes }: { id: string; changes: TaskChanges }) =>
    toTask(await patchTask(id, toUpdateTaskRequest(changes))),
);

/**
 * Creates a task and adds it to the `tasks` slice once the server returns it.
 * Unwrap it to wait for the result: `await dispatch(createTask(newTask)).unwrap()`.
 */
export const createTask = createAsyncThunk('tasks/createTask', async (task: NewTask) =>
  toTask(await postTask(toCreateTaskRequest(task))),
);

/** Reloads one task from the API and replaces it in the `tasks` slice. */
export const fetchTask = createAsyncThunk('tasks/fetchTask', async (taskId: string) =>
  toTask(await getTask(taskId)),
);

/**
 * Hands the current user's place on a task to `userIds`, then reloads the task, which
 * now has them as participants instead of the current user.
 * Unwrap it to wait for the result: `await dispatch(delegateTask(...)).unwrap()`.
 */
export const delegateTask = createAsyncThunk(
  'tasks/delegateTask',
  async ({ taskId, userIds }: { taskId: string; userIds: string[] }, { dispatch }) => {
    await postDelegateTask(taskId, userIds);
    // The delegation went through even if this reload fails; the next fetch catches up.
    await dispatch(fetchTask(taskId));
  },
);
