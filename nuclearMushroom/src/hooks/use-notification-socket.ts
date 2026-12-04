import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { openNotificationSocket } from '@/notifications/socket';
import { getUser } from '@/services/api/profile.api';
import { useAppDispatch } from '@/store';
import { notificationReceived } from '@/store/notifications/notifications.slice';
import { fetchNotifications } from '@/store/notifications/notifications.thunks';
import { fetchTask } from '@/store/tasks/tasks.thunks';

/**
 * Keeps the live notifications socket open while signed in (`isActive`) and the app is
 * in the foreground; in the background pushes take over. Each notification goes into
 * the store (the Notifications tab shows it at once) and its task is reloaded, so status
 * and participants are current everywhere.
 */
export function useNotificationSocket(isActive: boolean): void {
  const dispatch = useAppDispatch();
  const [isForeground, setIsForeground] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setIsForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!isActive || !isForeground) return;
    return openNotificationSocket({
      onNotification: (notification) => {
        dispatch(notificationReceived(notification));
        void dispatch(fetchTask(notification.taskId));
      },
      onOpen: () => void dispatch(fetchNotifications()),
      // Any authenticated request refreshes an expired access token.
      onUnauthorized: async () => {
        await getUser();
      },
    });
  }, [isActive, isForeground, dispatch]);
}
