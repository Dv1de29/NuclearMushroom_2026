import { Stack } from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'complete-setup',
};

/** Mandatory first-login E2EE key setup flow; blocks all other tabs until completed. */
export default function SetupLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
      <Stack.Screen name="complete-setup" />
    </Stack>
  );
}
