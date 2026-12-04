import { createAsyncThunk } from '@reduxjs/toolkit';

import { getTasks, toTask } from '@/services/api/tasks.api';

/** Loads every task from the API into the `tasks` slice, replacing what was there. */
export const fetchTasks = createAsyncThunk('tasks/fetchTasks', async () =>
  (await getTasks()).map(toTask),
);
