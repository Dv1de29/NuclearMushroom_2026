import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/use-colors';

/** Add Task screen. Empty for now. */
export default function AddTaskPage() {
  const colors = useColors();

  return (
    <SafeAreaView
      // No bottom edge: the navbar below already covers the bottom safe area.
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
