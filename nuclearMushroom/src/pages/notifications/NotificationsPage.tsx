import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';

/** The Notifications tab: what happened on your tasks. Empty for now. */
export default function NotificationsPage() {
  const colors = useColors();

  return (
    <SafeAreaView
      // No bottom edge: the navbar below already covers the bottom safe area.
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <View style={styles.header}>
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          Your notifications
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
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
});
