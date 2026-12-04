import { Stack } from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'login',
};

/** Auth flow screens (Login / Register), shown without the bottom tab bar. */
export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
    </Stack>
  );
}
