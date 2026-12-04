import { CalendarDays } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import type { SemanticColors } from '@/theme/colors';
import type { Task, TaskPerson, TaskPriority } from '@/types/task';
import { Avatar } from '../avatar';
import { countDays, formatDate, formatDateRange } from '@/utils/date';

import { AVATAR_BORDER, AVATAR_OVERLAP, AVATAR_SIZE, styles } from './styles';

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

/** Show at most this many avatars; the rest become "+N". */
const MAX_AVATARS = 2;

interface PeopleTaskProps {
  task: Task;
  onPress?: () => void;
}

/** Task card: priority and progress, title, the days it runs, due date and the people on it. */
export function PeopleTask({ task, onPress }: PeopleTaskProps) {
  const colors = useColors();
  const priority = priorityColors(colors, task.priority);
  const cardColor = colors.surface.top;
  const dayCount = countDays(task.startDate, task.endDate);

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

      <View style={styles.dateRow}>
        <CalendarDays color={colors.text.secondary} size={20} />
        <Text style={[styles.dateText, { color: colors.text.secondary }]}>
          {formatDateRange(task.startDate, task.endDate)} · {dayCount === 1 ? '1 day' : `${dayCount} days`}
        </Text>
      </View>

      <View style={styles.bottomRow}>
        <Text style={[styles.dueText, { color: colors.text.secondary }]}>
          Due Date:{' '}
          <Text style={[styles.dueDate, { color: colors.text.primary }]}>
            {formatDate(task.endDate)}
          </Text>
        </Text>
        <AvatarStack people={task.participants} borderColor={cardColor} />
      </View>
    </Pressable>
  );
}

/** Overlapping round photos of the assignees, ringed in the card color. */
function AvatarStack({ people, borderColor }: { people: TaskPerson[]; borderColor: string }) {
  const colors = useColors();
  const shown = people.slice(0, MAX_AVATARS);
  const hiddenCount = people.length - shown.length;
  // Ringed in the card color so overlapping photos read as separate circles.
  const ring = { borderWidth: AVATAR_BORDER, borderColor };
  const overlap = { marginLeft: -AVATAR_OVERLAP };

  return (
    <View
      style={styles.avatars}
      accessible
      accessibilityLabel={`Assigned to ${people.map((p) => p.username).join(', ')}`}>
      {shown.map((person, index) => (
        <Avatar
          key={person.id}
          name={person.username}
          imageUrl={person.imageUrl}
          size={AVATAR_SIZE}
          style={[ring, index > 0 && overlap]}
        />
      ))}
      {hiddenCount > 0 && (
        <View
          style={[
            styles.more,
            { backgroundColor: colors.surface.underground },
            ring,
            overlap,
          ]}>
          <Text style={[styles.moreText, { color: colors.text.primary }]}>+{hiddenCount}</Text>
        </View>
      )}
    </View>
  );
}
