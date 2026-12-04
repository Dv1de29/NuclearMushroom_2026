import { router } from 'expo-router';
import { type BottomTabBarProps, Tabs } from 'expo-router/tabs';
import { Bell, CalendarDays, House, type LucideIcon, Plus, User } from 'lucide-react-native';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { ElevatedButton } from '@/ui-components';

/**
 * Label and icon for each tab, keyed by route name (the file name in `src/app/(tabs)/`).
 * The order here is the order in the navbar. A new tab needs a file in `(tabs)/` and an entry here.
 */
const TABS: { name: string; label: string; icon: LucideIcon }[] = [
  { name: 'index', label: 'Home', icon: House },
  { name: 'calendar', label: 'Calendar', icon: CalendarDays },
  { name: 'notifications', label: 'Notifications', icon: Bell },
  { name: 'profile', label: 'Profile', icon: User },
];

/** The + goes after this many tabs (the middle of the navbar). */
const ADD_BUTTON_POSITION = 2;

/**
 * The app's tab navigator: Expo Router's `Tabs`, with our own navbar as the tab bar
 * (same approach as Dilemmo's `FloatingTabBar`).
 */
export default function AppTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <Navbar {...props} />}>
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
      ))}
    </Tabs>
  );
}

/** The navbar: a row of tab links with the + button, on `surface.underground`. */
function Navbar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const colors = useColors();

  return (
    <View
      role="tablist"
      style={[
        styles.navbar,
        // Keeps the items above the home indicator / gesture bar.
        { backgroundColor: colors.surface.underground, paddingBottom: insets.bottom + Spacing.two },
      ]}>
      {state.routes.map((route, index) => {
        const tab = TABS.find((t) => t.name === route.name);
        if (!tab) return null;

        const isFocused = index === state.index;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!isFocused && !event.defaultPrevented) navigateToTab(route.key);
        };

        return (
          <Fragment key={route.key}>
            {index === ADD_BUTTON_POSITION && <AddTaskButton />}
            <NavbarItem label={tab.label} icon={tab.icon} isFocused={isFocused} onPress={onPress} />
          </Fragment>
        );
      })}
    </View>
  );
}

const NAVBAR_ICON_SIZE = 24;

interface NavbarItemProps {
  label: string;
  /** A Lucide icon component, e.g. `House`. Drawn in the item's color. */
  icon: LucideIcon;
  isFocused: boolean;
  onPress: () => void;
}

/** One navbar link. */
function NavbarItem({ label, icon: Icon, isFocused, onPress }: NavbarItemProps) {
  const colors = useColors();
  const color = isFocused ? colors.text.primary : colors.text.tertiary;

  return (
    <Pressable
      onPress={onPress}
      role="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isFocused }}
      style={styles.item}>
      <Icon color={color} size={NAVBAR_ICON_SIZE} strokeWidth={isFocused ? 2.5 : 2} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

/** The raised + in the navbar. Not a tab: opens the Add Task modal over the app. */
function AddTaskButton() {
  return (
    <ElevatedButton
      onPress={() => router.push('/add-task')}
      accessibilityLabel="Add task"
      iconOnlySize={ADD_BUTTON_SIZE}
      icon={(color) => <Plus color={color} size={28} strokeWidth={3} />}
    />
  );
}

const ADD_BUTTON_SIZE = 48;

const styles = StyleSheet.create({
  navbar: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingTop: Spacing.two,
  },
  item: {
    alignItems: 'center',
    gap: Spacing.half,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
});
