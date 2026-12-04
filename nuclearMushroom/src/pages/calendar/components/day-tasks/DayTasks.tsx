import { Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import type { Task } from '@/types/task';
import { PeopleTask } from '@/ui-components';
import { formatDate, toIsoDate } from '@/utils/date';

import { styles } from './styles';

interface DayTasksProps {
  day: Date;
  /** The tasks running on `day`. */
  tasks: Task[];
  onTaskPress: (task: Task) => void;
}

/** The selected day's date and task count, then a card per task (or a note when there are none). */
export function DayTasks({ day, tasks, onTaskPress }: DayTasksProps) {
  const colors = useColors();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          {formatDate(toIsoDate(day))}
        </Text>
        <Text style={[styles.count, { color: colors.text.tertiary }]}>
          {tasks.length === 1 ? '1 task' : `${tasks.length} tasks`}
        </Text>
      </View>

      {tasks.length > 0 ? (
        // A few cards a day, so a plain map; the page's ScrollView does the scrolling.
        <View style={styles.list}>
          {tasks.map((task) => (
            <PeopleTask key={task.id} task={task} onPress={() => onTaskPress(task)} />
          ))}
        </View>
      ) : (
        <Text style={[styles.empty, { color: colors.text.tertiary }]}>No tasks on this day.</Text>
      )}
    </View>
  );
}
