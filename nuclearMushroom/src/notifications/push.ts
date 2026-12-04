import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { localAuditLogger } from '@/audit/localAudit';
import { registerDevice, unregisterDevice } from '@/services/api/devices.api';

/**
 * Push notifications through Firebase Cloud Messaging, so the phone hears about tasks
 * while the app is closed. The server sends them (backend/api/push.py); this file asks
 * for permission and tells the server where to send.
 *
 * Pushes never carry task content (it's end-to-end encrypted): only who did what and the
 * task id. Opening one opens the task, which is decrypted here as usual.
 */

/** Android channel pushes arrive on. Must match `ANDROID_CHANNEL_ID` in backend/api/push.py. */
export const TASKS_CHANNEL_ID = 'tasks';

/** A push's data, as the server sends it (all strings). */
export interface TaskPushData {
  type: 'assigned' | 'review-requested' | 'completed';
  task_id: string;
  notification_id: string;
}

// Pushes that arrive while the app is open still show as a banner and in the tray.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** The task a push is about, or `null` if it isn't one of ours. */
export function taskIdOf(notification: Notifications.Notification): number | null {
  const { content, trigger } = notification.request;
  const remoteData =
    trigger && typeof trigger === 'object' && 'remoteMessage' in trigger
      ? trigger.remoteMessage?.data
      : undefined;
  const data = (content.data ?? remoteData ?? {}) as Partial<TaskPushData>;
  const taskId = Number(data.task_id);
  return Number.isInteger(taskId) && taskId > 0 ? taskId : null;
}

/**
 * Asks for permission (Android 13+ shows a prompt once) and registers this phone's FCM
 * token with the server for the signed-in user. Does nothing if permission is refused.
 */
export async function registerForPushAsync(): Promise<void> {
  if (Platform.OS !== 'android') return; // FCM only; iOS would need APNs.

  // The channel must exist before asking, or Android 13+ shows no prompt.
  await Notifications.setNotificationChannelAsync(TASKS_CHANNEL_ID, {
    name: 'Tasks',
    description: 'Tasks given to you, reviews asked of you, and tasks you took part in being completed.',
    importance: AndroidImportance.HIGH,
  });

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  if (status !== 'granted') return;

  const { data: token } = await Notifications.getDevicePushTokenAsync();
  await sendToken(String(token));
}

/** Registers a token FCM handed out later (tokens can rotate). */
export async function sendToken(token: string): Promise<void> {
  await registerDevice(token);
  await localAuditLogger.log('PUSH_REGISTERED');
}

/**
 * Stops pushes to this phone for the signed-in user. Call before signing out, while the
 * session still works. Best-effort: never blocks signing out.
 */
export async function unregisterForPushAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return;
    const { data: token } = await Notifications.getDevicePushTokenAsync();
    await unregisterDevice(String(token));
    await localAuditLogger.log('PUSH_UNREGISTERED');
  } catch (error) {
    if (__DEV__) console.warn('[push] unregister failed:', error);
  }
}
