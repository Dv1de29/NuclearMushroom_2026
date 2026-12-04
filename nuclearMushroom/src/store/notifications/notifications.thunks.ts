import { createAsyncThunk } from '@reduxjs/toolkit';

import { apiErrorMessage } from '@/services/api/api-error';
import { getNotifications } from '@/services/api/notifications.api';
import type { RootState } from '@/store';
import { fetchTasks } from '@/store/tasks/tasks.thunks';
import type { AppNotification } from '@/types/notification';

/**
 * Loads the latest notifications, replacing what was there. If one is about a task that
 * isn't loaded yet (e.g. just given to you), reloads the tasks so it shows its title.
 */
export const fetchNotifications = createAsyncThunk<
  AppNotification[],
  void,
  { state: RootState; rejectValue: string }
>('notifications/fetchNotifications', async (_, { dispatch, getState, rejectWithValue }) => {
  try {
    const notifications = await getNotifications();
    const tasks = getState().tasks.entities;
    if (notifications.some((notification) => !tasks[notification.taskId])) {
      void dispatch(fetchTasks());
    }
    return notifications;
  } catch (error) {
    return rejectWithValue(apiErrorMessage(error, 'Could not load your notifications.'));
  }
});
