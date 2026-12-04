import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { findMockTask } from '@/mocks/tasks.mock';
import { BackButton } from '@/ui-components';

interface TaskPageProps {
  taskId: string;
}

/** One task's details, shown as a modal (no navbar). Only the title for now. */
export default function TaskPage({ taskId }: TaskPageProps) {
  const colors = useColors();
  const task = findMockTask(taskId);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <View style={styles.header}>
        <BackButton variant="close" />
      </View>

      <View style={styles.content}>
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          {task?.title ?? 'Task not found'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
  },
});
