import { router } from 'expo-router';
import { ArrowLeft, X } from 'lucide-react-native';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

interface BackButtonProps {
  /** `back` shows an arrow (pushed pages), `close` an X (modals). Both go back. */
  variant?: 'back' | 'close';
  /** Overrides the default: go back, or to Home when there's nothing to go back to. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Round back-arrow (or X) button. Closes a modal or returns from a pushed page.
 *
 * Opened straight from a link there's no screen behind, so it goes to Home instead.
 */
export function BackButton({ variant = 'back', onPress, style }: BackButtonProps) {
  const colors = useColors();
  const Icon = variant === 'close' ? X : ArrowLeft;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <Pressable
      onPress={onPress ?? goBack}
      role="button"
      accessibilityLabel={variant === 'close' ? 'Close' : 'Go back'}
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors.surface.underground },
        pressed && styles.pressed,
        style,
      ]}>
      <Icon color={colors.text.primary} size={22} />
    </Pressable>
  );
}
