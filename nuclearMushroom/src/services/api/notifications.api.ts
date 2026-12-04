import type { AppNotification } from '@/types/notification';

import type { NotificationApiResponse } from './api.types';
import { getRequest } from './client';
import { API_URL } from './config';

/** The signed-in user's latest notifications, newest first. */
export const getNotifications = async (): Promise<AppNotification[]> => {
  const notifications = await getRequest<NotificationApiResponse[]>('/notifications/');
  return notifications.map(toNotification);
};

/** Converts the backend's notification (REST or WebSocket) to the app's `AppNotification`. */
export const toNotification = (notification: NotificationApiResponse): AppNotification => ({
  id: notification.id,
  type: notification.type,
  taskId: notification.task,
  actor: notification.actor
    ? {
        id: notification.actor.id,
        username: notification.actor.username,
        imageUrl: notification.actor.image_url || undefined,
      }
    : null,
  isRead: notification.is_read,
  createdAt: notification.created_at,
});

/**
 * The live notifications socket, next to the API: `https://host/api` becomes
 * `wss://host/ws/notifications/` (and `http` becomes `ws`, for local development).
 */
export const NOTIFICATIONS_SOCKET_URL = `${API_URL.replace(/^http/, 'ws').replace(/\/api\/?$/, '')}/ws/notifications/`;
