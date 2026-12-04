import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import {
  Pressable,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

export interface AuthInputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  icon: LucideIcon;
  error?: string | null;
  isPassword?: boolean;
}

/** Themed form input used on Login and Register screens. */
export function AuthInput({
  label,
  icon: Icon,
  error,
  isPassword = false,
  onFocus,
  onBlur,
  ...inputProps
}: AuthInputProps) {
  const colors = useColors();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const borderColor = error
    ? colors.negative.solid
    : isFocused
      ? colors.border.accent
      : colors.border.default;

  const iconColor = error
    ? colors.negative.solid
    : isFocused
      ? colors.accent.solid
      : colors.text.tertiary;

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: colors.text.secondary }]}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surface.top,
            borderColor,
          },
        ]}>
        <Icon color={iconColor} size={18} />
        <TextInput
          {...inputProps}
          secureTextEntry={isPassword && !isPasswordVisible}
          placeholderTextColor={colors.text.disabled}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, { color: colors.text.primary }]}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setIsPasswordVisible((prev) => !prev)}
            role="button"
            accessibilityLabel={isPasswordVisible ? 'Hide password' : 'Show password'}
            hitSlop={8}
            style={styles.toggleButton}>
            {isPasswordVisible ? (
              <EyeOff color={colors.text.tertiary} size={18} />
            ) : (
              <Eye color={colors.text.tertiary} size={18} />
            )}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text style={[styles.errorText, { color: colors.negative.text }]}>{error}</Text>
      ) : null}
    </View>
  );
}
