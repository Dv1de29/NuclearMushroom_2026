import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useAppBootstrap } from '@/hooks/use-app-bootstrap';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useNotificationSocket } from '@/hooks/use-notification-socket';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import LoadingPage from '@/pages/loading/LoadingPage';
import { persistor, store, useAppSelector } from '@/store';
import {
  selectAuthRole,
  selectIsAuthenticated,
  selectMustChangePassword,
} from '@/store/auth/auth.slice';
import { semanticColors } from '@/theme/colors';

SplashScreen.preventAutoHideAsync();

/** Applies the active light/dark theme and enforces the 4-way auth/setup/role route guard. */
function ThemedApp() {
  const colorMode = useColorScheme();
  const { isReady } = useAppBootstrap();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const mustChangePassword = useAppSelector(selectMustChangePassword);
  const authRole = useAppSelector(selectAuthRole);

  const isActivated = isAuthenticated && !mustChangePassword;
  const isAdmin = isActivated && authRole === 'admin';
  const isStandardUser = isActivated && authRole !== 'admin';

  // Once a signed-in standard user is ready, so a tapped push can open its task straight away.
  usePushNotifications(isReady && isStandardUser);
  // Live notifications while the app is open (pushes cover it while closed).
  useNotificationSocket(isReady && isStandardUser);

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
      {/* Root stack with 4-way role & activation guards:
          (auth)/   → unauthenticated Login screen
          (setup)/  → mandatory first-login password + E2EE key setup
          (admin)/  → admin-only management tabs (Accounts, Teams, Profile)
          (tabs)/ + (modals)/ → standard user task workspace */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!isAuthenticated}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={isAuthenticated && mustChangePassword}>
          <Stack.Screen name="(setup)" />
        </Stack.Protected>
        <Stack.Protected guard={isAdmin}>
          <Stack.Screen name="(admin)" />
        </Stack.Protected>
        <Stack.Protected guard={isStandardUser}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="(modals)" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      {/* Covers the app while it gets ready underneath. */}
      {!isReady && <LoadingPage />}
      {/* Last, so the launch animation plays on top of everything. */}
      <AnimatedSplashOverlay />
    </ThemeProvider>
  );
}

/** Root Expo Router layout providing Redux store, persisted settings, and theme context. */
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
