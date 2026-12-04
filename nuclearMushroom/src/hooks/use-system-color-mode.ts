import { useEffect, useState } from 'react';
import { Appearance, AppState } from 'react-native';

import type { ColorMode } from '@/theme/colors';

const getSystemColorMode = (): ColorMode =>
  Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';

/**
 * The phone's light/dark mode, re-checked when the app returns to the foreground.
 *
 * Deliberately not RN's `useColorScheme()`: on iOS the system briefly reports the
 * opposite scheme while the app is backgrounded (it snapshots the app in both
 * appearances), which makes the UI flicker on app-switch. Only trusting changes
 * while the app is active avoids that. Same approach as Dilemmo's `useAppearance`.
 */
export function useSystemColorMode(): ColorMode {
  const [systemMode, setSystemMode] = useState<ColorMode>(getSystemColorMode);

  useEffect(() => {
    const sync = () => setSystemMode(getSystemColorMode());

    const appearanceSub = Appearance.addChangeListener(() => {
      if (AppState.currentState === 'active') sync();
    });
    const appStateSub = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync();
    });

    return () => {
      appearanceSub.remove();
      appStateSub.remove();
    };
  }, []);

  return systemMode;
}
