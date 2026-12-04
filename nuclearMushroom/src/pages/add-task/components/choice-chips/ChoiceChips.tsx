import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

interface ChoiceChipsProps<T extends string> {
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}

/** A row of pills; exactly one is selected. */
export function ChoiceChips<T extends string>({
  options,
  labels,
  value,
  onChange,
}: ChoiceChipsProps<T>) {
  const colors = useColors();

  return (
    <View role="radiogroup" style={styles.row}>
      {options.map((option) => {
        const isSelected = option === value;
        return (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            role="radio"
            accessibilityState={{ selected: isSelected }}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: isSelected ? colors.text.primary : colors.surface.top,
                borderColor: isSelected ? colors.text.primary : colors.border.default,
              },
              pressed && styles.pressed,
            ]}>
            <Text
              style={[
                styles.chipText,
                { color: isSelected ? colors.text.inverted : colors.text.secondary },
              ]}>
              {labels[option]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
