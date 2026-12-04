import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAppDispatch, useAppSelector } from '@/store';
import {
  selectAllNotifications,
  selectNotificationsError,
  selectNotificationsLoadStatus,
} from '@/store/notifications/notifications.slice';
import { fetchNotifications } from '@/store/notifications/notifications.thunks';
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

/**
 * The signed-in user's notifications, for the Notifications tab. New ones arrive live
 * over the socket (`useNotificationSocket`); this also reloads them each time the tab
 * comes into view and on pull to refresh.
 */
export function useNotifications(): NotificationsState {
  const dispatch = useAppDispatch();
  const notifications = useAppSelector(selectAllNotifications);
  const loadStatus = useAppSelector(selectNotificationsLoadStatus);
  const error = useAppSelector(selectNotificationsError);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void dispatch(fetchNotifications());
    }, [dispatch]),
  );

  const refresh = () => {
    setIsRefreshing(true);
    void dispatch(fetchNotifications()).finally(() => setIsRefreshing(false));
  };

  return {
    notifications,
    isLoading: notifications.length === 0 && (loadStatus === 'idle' || loadStatus === 'loading'),
    isRefreshing,
    // Shown only when there's nothing else to show.
    error: notifications.length === 0 ? error : null,
    refresh,
  };
}
