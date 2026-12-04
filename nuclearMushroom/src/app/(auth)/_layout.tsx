import { Stack } from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'login',
};

/** Auth flow screen (Login only — accounts are provisioned by workspace admins). */
export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
    </Stack>
  );
}
