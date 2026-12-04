import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { persistor, store } from '@/store';
import { semanticColors } from '@/theme/colors';

SplashScreen.preventAutoHideAsync();

function ThemedApp() {
  const colorMode = useColorScheme();

  // Paint navigation backgrounds from our tokens, else react-navigation's
  // default white/black shows through behind screens.
  const navigationTheme = useMemo(() => {
    const base = colorMode === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: { ...base.colors, background: semanticColors[colorMode].surface.background },
    };
  }, [colorMode]);

  return (
    <ThemeProvider value={navigationTheme}>
      {/* Inverted: light glyphs on a dark app, dark glyphs on a light one. */}
      <StatusBar style={colorMode === 'dark' ? 'light' : 'dark'} />
      <AnimatedSplashOverlay />
      <AppTabs />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <Provider store={store}>
      {/* Renders nothing until saved settings load, so the first frame already
          has the user's appearance. The native splash stays up meanwhile. */}
      <PersistGate loading={null} persistor={persistor}>
        <ThemedApp />
      </PersistGate>
    </Provider>
  );
}
