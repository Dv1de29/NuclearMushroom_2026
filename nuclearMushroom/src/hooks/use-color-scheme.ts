import { useSystemColorMode } from '@/hooks/use-system-color-mode';
import { useAppSelector } from '@/store';
import { selectAppearance } from '@/store/settings/settings.slice';
import type { ColorMode } from '@/theme/colors';

/**
 * The light/dark mode the app should render in: the user's Settings choice,
 * with `system` resolved to the phone's current mode.
 *
 * Use this instead of RN's `useColorScheme()`, which ignores the user's choice.
 */
export function useColorScheme(): ColorMode {
  const appearance = useAppSelector(selectAppearance);
  const systemMode = useSystemColorMode();
  return appearance === 'system' ? systemMode : appearance;
}
