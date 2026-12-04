import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/use-colors';

/** Add Task screen, shown as a modal (no navbar). Empty for now. */
export default function AddTaskPage() {
  const colors = useColors();

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.surface.background }]}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
