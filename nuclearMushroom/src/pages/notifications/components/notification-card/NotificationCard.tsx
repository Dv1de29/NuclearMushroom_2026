import { Pressable, Text } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import type { AppNotification, NotificationType } from '@/types/notification';
import { formatShortDateTime } from '@/utils/date';

import { styles } from './styles';

const TITLE: Record<NotificationType, string> = {
  assigned: 'New task',
  'review-requested': 'Review requested',
  completed: 'Task completed',
};

/** What happened, e.g. `bob completed "Fix login"`. */
const describe = (type: NotificationType, actor: string, task: string) => {
  switch (type) {
    case 'assigned':
      return `${actor} gave you ${task}`;
    case 'review-requested':
      return `${actor} asked you to review ${task}`;
    case 'completed':
      return `${actor} completed ${task}`;
  }
};

interface NotificationCardProps {
  notification: AppNotification;
  /** The task's decrypted title, if the task is loaded. */
  taskTitle?: string;
  onPress?: () => void;
}

/** One notification: a title, then who did what to which task and when. */
export function NotificationCard({ notification, taskTitle, onPress }: NotificationCardProps) {
  const colors = useColors();
  const actor = notification.actor?.username ?? 'Someone';
  const task = taskTitle ? `“${taskTitle}”` : 'a task';
  const subtitle = `${describe(notification.type, actor, task)} · ${formatShortDateTime(notification.createdAt)}`;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`${TITLE[notification.type]}. ${subtitle}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface.top },
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.title, { color: colors.text.primary }]}>
        {TITLE[notification.type]}
      </Text>
      <Text style={[styles.subtitle, { color: colors.text.secondary }]}>{subtitle}</Text>
    </Pressable>
  );
}
