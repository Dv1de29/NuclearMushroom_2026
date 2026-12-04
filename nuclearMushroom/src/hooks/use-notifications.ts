import * as Notifications from 'expo-notifications';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { apiErrorMessage } from '@/services/api/api-error';
import { getNotifications } from '@/services/api/notifications.api';
import { type AppThunk, useAppDispatch } from '@/store';
import { fetchTasks } from '@/store/tasks/tasks.thunks';
import type { AppNotification } from '@/types/notification';

interface NotificationsState {
  notifications: AppNotification[];
  /** First load, before anything is shown. */
  isLoading: boolean;
  /** Pull to refresh. */
  isRefreshing: boolean;
  error: string | null;
  refresh: () => void;
}

/** Reloads the tasks if some notification is about a task that isn't loaded yet. */
const loadMissingTasks =
  (notifications: AppNotification[]): AppThunk =>
  (dispatch, getState) => {
    const tasks = getState().tasks.entities;
    if (notifications.some((notification) => !tasks[notification.taskId])) {
      void dispatch(fetchTasks());
    }
  };

/**
 * The signed-in user's notifications, for the Notifications tab. Loads each time the
 * tab comes into view, on pull to refresh, and when a push arrives while it's open.
 * Screen data, not shared state, so it isn't kept in Redux.
 */
export function useNotifications(): NotificationsState {
  const dispatch = useAppDispatch();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (isPullToRefresh: boolean) => {
      if (isPullToRefresh) setIsRefreshing(true);
      try {
        const latest = await getNotifications();
        setNotifications(latest);
        setError(null);
        // So a new task's notification shows its title, not "a task".
        dispatch(loadMissingTasks(latest));
      } catch (reason) {
        setError(apiErrorMessage(reason, 'Could not load your notifications.'));
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [dispatch],
  );

  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load]),
  );

  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener(() => void load(false));
    return () => subscription.remove();
  }, [load]);

  return { notifications, isLoading, isRefreshing, error, refresh: () => void load(true) };
}
