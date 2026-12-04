import { Stack } from 'expo-router';

/**
 * Pages in `(modals)/` slide up over the app, covering the navbar.
 * The root layout presents this whole group as a modal; inside it, further
 * pages push normally (e.g. a second step of a form).
 */
export default function ModalsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
