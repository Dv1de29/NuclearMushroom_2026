import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';

/**
 * Full-screen loader shown at launch, on top of the app, while startup work
 * runs (see `useAppBootstrap`). Placeholder design for now.
 */
export default function LoadingPage() {
  const colors = useColors();

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <Text style={[styles.text, { color: colors.text.primary }]}>LOADING</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '800',
    letterSpacing: 2,
  },
});
