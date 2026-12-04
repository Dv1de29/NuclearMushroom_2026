import {
  createEntityAdapter,
  createSelector,
  createSlice,
  type PayloadAction,
  type Update,
} from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import type { Task } from '@/types/task';

import { fetchTasks } from './tasks.thunks';

/**
 * Every task, stored once by id (`ids` + `entities`), so a task changed in one
 * place updates everywhere it shows. Ordered by due date, soonest first.
 */
const tasksAdapter = createEntityAdapter<Task>({
  sortComparer: (a, b) => a.endDate.localeCompare(b.endDate),
});

export interface TasksState extends ReturnType<typeof tasksAdapter.getInitialState> {
  /** Where the last `fetchTasks` is. */
  loadStatus: 'idle' | 'loading' | 'succeeded' | 'failed';
  /** The last fetch error, while `loadStatus` is `failed`. */
  error: string | null;
}

const initialState: TasksState = tasksAdapter.getInitialState({
  loadStatus: 'idle',
  error: null,
});

const tasksSlice = createSlice({
  name: 'tasks',
  initialState,
  reducers: {
    /** Adds a task, or replaces the one with the same id. */
    taskUpserted(state, action: PayloadAction<Task>) {
      tasksAdapter.upsertOne(state, action.payload);
    },
    /** Changes some fields of a task: `{ id, changes }`. */
    taskUpdated(state, action: PayloadAction<Update<Task, string>>) {
      tasksAdapter.updateOne(state, action.payload);
    },
    taskRemoved(state, action: PayloadAction<string>) {
      tasksAdapter.removeOne(state, action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTasks.pending, (state) => {
        state.loadStatus = 'loading';
        state.error = null;
      })
      .addCase(fetchTasks.fulfilled, (state, action) => {
        state.loadStatus = 'succeeded';
        tasksAdapter.setAll(state, action.payload);
      })
      // The tasks already loaded stay.
      .addCase(fetchTasks.rejected, (state, action) => {
        state.loadStatus = 'failed';
        state.error = action.error.message ?? 'Could not load tasks';
      });
  },
});

export const { taskUpserted, taskUpdated, taskRemoved } = tasksSlice.actions;
export const tasksReducer = tasksSlice.reducer;

// Selectors take the whole store state, e.g. `useAppSelector(selectAllTasks)`.

export const {
  /** Every task, by due date. */
  selectAll: selectAllTasks,
  /** One task, or `undefined`: `useAppSelector((state) => selectTaskById(state, id))`. */
  selectById: selectTaskById,
} = tasksAdapter.getSelectors((state: RootState) => state.tasks);

export const selectTasksLoadStatus = (state: RootState) => state.tasks.loadStatus;

// createSelector returns the same array until the tasks change, so screens don't re-render for nothing.

/** Tasks being worked on: in progress or in review. */
export const selectOngoingTasks = createSelector([selectAllTasks], (tasks) =>
  tasks.filter((task) => task.status === 'in-progress' || task.status === 'in-review'),
);

/** Tasks not started yet. */
export const selectUpcomingTasks = createSelector([selectAllTasks], (tasks) =>
  tasks.filter((task) => task.status === 'todo'),
);

/**
 * Tasks running on a day: from their start date to their end date, both included.
 * `useAppSelector((state) => selectTasksOnDay(state, '2026-08-25'))`.
 */
export const selectTasksOnDay = createSelector(
  [selectAllTasks, (_state: RootState, isoDate: string) => isoDate],
  // ISO dates compare correctly as strings.
  (tasks, isoDate) =>
    tasks.filter((task) => task.startDate <= isoDate && isoDate <= task.endDate),
);
