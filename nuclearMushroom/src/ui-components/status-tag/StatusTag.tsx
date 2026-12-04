import { StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import type { SemanticColors } from '@/theme/colors';
import type { TaskStatus } from '@/types/task';

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  'in-progress': 'In progress',
  'in-review': 'In review',
  done: 'Done',
};

const statusColors = (colors: SemanticColors, status: TaskStatus) => {
  switch (status) {
    case 'todo':
      return { background: colors.surface.underground, text: colors.text.primary };
    case 'in-progress':
      return { background: colors.caution.surface, text: colors.caution.text };
    case 'in-review':
      return { background: colors.accent.surface, text: colors.accent.text };
    case 'done':
      return { background: colors.positive.surface, text: colors.positive.text };
  }
};

/** Small colored tag with a task's status, e.g. "In progress". */
export function StatusTag({ status }: { status: TaskStatus }) {
  const colors = useColors();
  const { background, text } = statusColors(colors, status);

  return (
    <View style={[styles.tag, { backgroundColor: background }]}>
      <Text style={[styles.label, { color: text }]}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  label: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
  },
});
