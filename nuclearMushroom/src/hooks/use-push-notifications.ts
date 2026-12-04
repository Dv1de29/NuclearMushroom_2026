import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { localAuditLogger } from '@/audit/localAudit';
import { registerForPushAsync, sendToken, taskIdOf } from '@/notifications/push';
import { useAppDispatch } from '@/store';
import { fetchTask } from '@/store/tasks/tasks.thunks';

/**
 * Push notifications while signed in (`isActive`):
 * - registers this phone with the server, and again whenever FCM rotates its token;
 * - a push arriving while the app is open refreshes that task;
 * - tapping a push, even one that started the app, opens that task.
 */
export function usePushNotifications(isActive: boolean): void {
  const dispatch = useAppDispatch();
  const lastResponse = Notifications.useLastNotificationResponse();
  const openedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isActive) return;

    registerForPushAsync().catch((error: unknown) => {
      if (__DEV__) console.warn('[push] register failed:', error);
    });
    const tokenSubscription = Notifications.addPushTokenListener(({ data }) => {
      sendToken(String(data)).catch((error: unknown) => {
        if (__DEV__) console.warn('[push] token update failed:', error);
      });
    });
    const receivedSubscription = Notifications.addNotificationReceivedListener((notification) => {
      const taskId = taskIdOf(notification);
      if (taskId !== null) void dispatch(fetchTask(taskId));
    });

    return () => {
      tokenSubscription.remove();
      receivedSubscription.remove();
    };
  }, [isActive, dispatch]);

  useEffect(() => {
    if (!isActive || !lastResponse) return;
    if (lastResponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    // Each tap opens its task once, not again on every re-render.
    const key = lastResponse.notification.request.identifier;
    if (openedRef.current === key) return;
    openedRef.current = key;
    Notifications.clearLastNotificationResponse();

    const taskId = taskIdOf(lastResponse.notification);
    if (taskId === null) return;
    void localAuditLogger.log('NOTIFICATION_OPENED', { details: { taskId } });
    void dispatch(fetchTask(taskId));
    router.push({ pathname: '/task/[taskId]', params: { taskId } });
  }, [isActive, lastResponse, dispatch]);
}
