import { useColorScheme } from '@/hooks/use-color-scheme';
import { type SemanticColors, semanticColors } from '@/theme/colors';

/**
 * Returns the semantic color tokens for the current light/dark mode.
 *
 * @example
 * const colors = useColors();
 * <View style={{ backgroundColor: colors.surface.background }} />
 */
export function useColors(): SemanticColors {
  const scheme = useColorScheme();
  return semanticColors[scheme === 'dark' ? 'dark' : 'light'];
}
