import { Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

type ChoiceChipsProps<T extends string | number> = {
  options: readonly T[];
  labels: Record<T, string>;
} & (
  | {
      /** One selected (default). */
      multiple?: false;
      value: T | null;
      onChange: (value: T) => void;
    }
  | {
      /** Any number selected; tapping a pill toggles it. */
      multiple: true;
      value: readonly T[];
      onChange: (value: T[]) => void;
    }
);

/** A row of pills: one selected, or several with `multiple`. */
export function ChoiceChips<T extends string | number>(props: ChoiceChipsProps<T>) {
  const { options, labels } = props;
  const colors = useColors();

  const isSelected = (option: T) =>
    props.multiple ? props.value.includes(option) : props.value === option;

  const press = (option: T) => {
    if (props.multiple) {
      props.onChange(
        props.value.includes(option)
          ? props.value.filter((v) => v !== option)
          : [...props.value, option],
      );
    } else {
      props.onChange(option);
    }
  };

  return (
    <View role={props.multiple ? 'group' : 'radiogroup'} style={styles.row}>
      {options.map((option) => {
        const selected = isSelected(option);
        return (
          <Pressable
            key={option}
            onPress={() => press(option)}
            role={props.multiple ? 'checkbox' : 'radio'}
            accessibilityState={props.multiple ? { checked: selected } : { selected }}
            style={({ pressed }) => [
              styles.chip,
              {
                backgroundColor: selected ? colors.text.primary : colors.surface.top,
                borderColor: selected ? colors.text.primary : colors.border.default,
              },
              pressed && styles.pressed,
            ]}>
            <Text
              style={[
                styles.chipText,
                { color: selected ? colors.text.inverted : colors.text.secondary },
              ]}>
              {labels[option]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
