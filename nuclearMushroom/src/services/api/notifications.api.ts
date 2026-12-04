import type { AppNotification } from '@/types/notification';

import type { NotificationApiResponse } from './api.types';
import { getRequest } from './client';

/** The signed-in user's latest notifications, newest first. */
export const getNotifications = async (): Promise<AppNotification[]> => {
  const notifications = await getRequest<NotificationApiResponse[]>('/notifications/');
  return notifications.map((notification) => ({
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
  }));
};
