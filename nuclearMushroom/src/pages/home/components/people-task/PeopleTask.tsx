import { Image } from 'expo-image';
import { Clock } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import type { SemanticColors } from '@/theme/colors';
import type { Task, TaskAssignee, TaskPriority } from '@/types/task';

import { AVATAR_OVERLAP, styles } from './styles';

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const priorityColors = (colors: SemanticColors, priority: TaskPriority) => {
  switch (priority) {
    case 'high':
      return { background: colors.negative.solid, text: colors.negative.onSolid };
    case 'medium':
      return { background: colors.caution.solid, text: colors.caution.onSolid };
    case 'low':
      return { background: colors.positive.solid, text: colors.positive.onSolid };
  }
};

/** "10:00 AM" */
const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

/** "August 25". Parsed as a local date, so it doesn't shift a day across time zones. */
const formatDueDate = (isoDate: string) => {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
  });
};

const initials = (name: string) =>
  name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** Show at most this many avatars; the rest become "+N". */
const MAX_AVATARS = 2;

interface PeopleTaskProps {
  task: Task;
  onPress?: () => void;
}

/** Task card: priority and progress, title, working hours, due date and the people on it. */
export function PeopleTask({ task, onPress }: PeopleTaskProps) {
  const colors = useColors();
  const priority = priorityColors(colors, task.priority);
  const cardColor = colors.surface.top;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      role="button"
      accessibilityLabel={`${task.title}, ${PRIORITY_LABEL[task.priority]} priority, ${task.progress}% done`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: cardColor },
        pressed && styles.pressed,
      ]}>
      <View style={styles.topRow}>
        <View style={[styles.priorityPill, { backgroundColor: priority.background }]}>
          <Text style={[styles.priorityText, { color: priority.text }]}>
            {PRIORITY_LABEL[task.priority]}
          </Text>
        </View>
        <Text
          accessibilityLabel={`${task.progress}% done`}
          style={[styles.progress, { color: colors.text.secondary }]}>
          {task.progress}%
        </Text>
      </View>

      <Text numberOfLines={2} style={[styles.title, { color: colors.text.primary }]}>
        {task.title}
      </Text>

      <View style={styles.timeRow}>
        <Clock color={colors.text.secondary} size={20} />
        <Text style={[styles.timeText, { color: colors.text.secondary }]}>
          {formatTime(task.startTime)} - {formatTime(task.endTime)}
        </Text>
      </View>

      <View style={styles.bottomRow}>
        <Text style={[styles.dueText, { color: colors.text.secondary }]}>
          Due Date:{' '}
          <Text style={[styles.dueDate, { color: colors.text.primary }]}>
            {formatDueDate(task.dueDate)}
          </Text>
        </Text>
        <AvatarStack people={task.assignees} borderColor={cardColor} />
      </View>
    </Pressable>
  );
}

/** Overlapping round photos of the assignees, ringed in the card color. */
function AvatarStack({ people, borderColor }: { people: TaskAssignee[]; borderColor: string }) {
  const colors = useColors();
  const shown = people.slice(0, MAX_AVATARS);
  const hiddenCount = people.length - shown.length;

  return (
    <View
      style={styles.avatars}
      accessible
      accessibilityLabel={`Assigned to ${people.map((p) => p.name).join(', ')}`}>
      {shown.map((person, index) => (
        <View
          key={person.id}
          style={[
            styles.avatar,
            { borderColor, backgroundColor: colors.surface.underground },
            index > 0 && { marginLeft: -AVATAR_OVERLAP },
          ]}>
          {person.imageUrl ? (
            <Image source={person.imageUrl} style={styles.avatarImage} contentFit="cover" />
          ) : (
            <Text style={[styles.avatarInitials, { color: colors.text.primary }]}>
              {initials(person.name)}
            </Text>
          )}
        </View>
      ))}
      {hiddenCount > 0 && (
        <View
          style={[
            styles.avatar,
            { borderColor, backgroundColor: colors.surface.underground, marginLeft: -AVATAR_OVERLAP },
          ]}>
          <Text style={[styles.avatarInitials, { color: colors.text.primary }]}>+{hiddenCount}</Text>
        </View>
      )}
    </View>
  );
}
