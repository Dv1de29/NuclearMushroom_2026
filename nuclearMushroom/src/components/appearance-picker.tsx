import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import {
  APPEARANCE_CHOICES,
  type AppearanceChoice,
  selectAppearance,
  setAppearance,
} from '@/store/settings/settings.slice';

const LABELS: Record<AppearanceChoice, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

/** Segmented control for the app's appearance setting. */
export function AppearancePicker() {
  const dispatch = useAppDispatch();
  const appearance = useAppSelector(selectAppearance);
  const colors = useColors();

  return (
    <View
      accessibilityRole="radiogroup"
      style={[styles.group, { backgroundColor: colors.surface.underground }]}>
      {APPEARANCE_CHOICES.map((choice) => {
        const selected = choice === appearance;
        return (
          <Pressable
            key={choice}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => dispatch(setAppearance(choice))}
            style={[styles.option, selected && { backgroundColor: colors.surface.selected }]}>
            <ThemedText
              type="smallBold"
              style={{ color: selected ? colors.text.primary : colors.text.secondary }}>
              {LABELS[choice]}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  option: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 8,
  },
});
