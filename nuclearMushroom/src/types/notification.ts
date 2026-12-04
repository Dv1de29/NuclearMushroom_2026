import type { TaskPerson } from './task';

export type NotificationType = 'assigned' | 'review-requested' | 'completed';

/** Something that happened on one of your tasks. */
export interface AppNotification {
  id: number;
  type: NotificationType;
  taskId: number;
  /** Who caused it; `null` if that account is gone. */
  actor: TaskPerson | null;
  isRead: boolean;
  /** ISO date-time. */
  createdAt: string;
}
