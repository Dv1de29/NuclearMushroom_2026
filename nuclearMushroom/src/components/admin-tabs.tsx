import { type BottomTabBarProps, Tabs } from 'expo-router/tabs';
import { Layers, type LucideIcon, User, Users } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';

const ADMIN_TABS: { name: string; label: string; icon: LucideIcon }[] = [
  { name: 'index', label: 'Accounts', icon: Users },
  { name: 'teams', label: 'Teams', icon: Layers },
  { name: 'profile', label: 'Profile', icon: User },
];

/**
 * Separate management-only tab navigator for Admin users (Accounts, Teams, Profile).
 * Admins never see standard user task/calendar/notification tabs.
 */
export default function AdminTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AdminNavbar {...props} />}>
      {ADMIN_TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
      ))}
    </Tabs>
  );
}

function AdminNavbar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const colors = useColors();

  return (
    <View
      role="tablist"
      style={[
        styles.navbar,
        {
          backgroundColor: colors.surface.underground,
          paddingBottom: insets.bottom + Spacing.two,
        },
      ]}>
      {state.routes.map((route, index) => {
        const tab = ADMIN_TABS.find((t) => t.name === route.name);
        if (!tab) return null;

        const isFocused = index === state.index;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        return (
          <AdminNavbarItem
            key={route.key}
            label={tab.label}
            icon={tab.icon}
            isFocused={isFocused}
            onPress={onPress}
          />
        );
      })}
    </View>
  );
}

const NAVBAR_ICON_SIZE = 24;

function AdminNavbarItem({
  label,
  icon: Icon,
  isFocused,
  onPress,
}: {
  label: string;
  icon: LucideIcon;
  isFocused: boolean;
  onPress: () => void;
}) {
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
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.one,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
});
