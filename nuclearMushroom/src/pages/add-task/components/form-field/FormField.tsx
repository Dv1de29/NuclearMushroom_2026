import type { ReactNode } from 'react';
import { Text, TextInput, type TextInputProps, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

interface FormFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  /** Shown in red under the input, and outlines it red. */
  error?: string;
  /** Replaces the text input, for fields that aren't typed (e.g. chips). */
  children?: ReactNode;
}

/** A label, then a text input (or `children`), then an error if there is one. */
export function FormField({ label, error, children, multiline, ...inputProps }: FormFieldProps) {
  const colors = useColors();

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text.secondary }]}>{label}</Text>
      {children ?? (
        <TextInput
          {...inputProps}
          multiline={multiline}
          accessibilityLabel={label}
          placeholderTextColor={colors.text.tertiary}
          style={[
            styles.input,
            multiline && styles.multiline,
            {
              color: colors.text.primary,
              backgroundColor: colors.surface.top,
              borderColor: error ? colors.negative.solid : colors.border.default,
            },
          ]}
        />
      )}
      {error && <Text style={[styles.error, { color: colors.negative.text }]}>{error}</Text>}
    </View>
  );
}
