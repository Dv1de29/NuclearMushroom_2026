import { Compass, House, type LucideIcon, Plus, User } from 'lucide-react-native';
import { TabList, TabSlot, TabTrigger, type TabTriggerSlotProps, Tabs } from 'expo-router/ui';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { ElevatedButton } from '@/ui-components';

/**
 * The app's tab navigator: the current tab's screen, with our own navbar under it.
 * Built on Expo Router's headless tabs, so the navbar is a plain styled row.
 */
export default function AppTabs() {
  const colors = useColors();
  const { bottom } = useSafeAreaInsets();

  return (
    <Tabs style={styles.tabs}>
      <TabSlot />
      <TabList
        style={[
          styles.navbar,
          // Keeps the items above the home indicator / gesture bar.
          { backgroundColor: colors.surface.underground, paddingBottom: bottom + Spacing.two },
        ]}>
        <TabTrigger name="index" href="/" asChild>
          <NavbarItem label="Home" icon={House} />
        </TabTrigger>
        <TabTrigger name="add-task" href="/add-task" asChild>
          <AddTaskButton />
        </TabTrigger>
        <TabTrigger name="explore" href="/explore" asChild>
          <NavbarItem label="Explore" icon={Compass} />
        </TabTrigger>
        <TabTrigger name="profile" href="/profile" asChild>
          <NavbarItem label="Profile" icon={User} />
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

interface NavbarItemProps extends Omit<TabTriggerSlotProps, 'ref'> {
  label: string;
  /** A Lucide icon component, e.g. `House`. Drawn in the item's color. */
  icon: LucideIcon;
}

const NAVBAR_ICON_SIZE = 24;

/** One navbar link. `TabTrigger asChild` passes in `isFocused` and the press handler. */
function NavbarItem({ label, icon: Icon, isFocused, ...pressableProps }: NavbarItemProps) {
  const colors = useColors();
  const color = isFocused ? colors.text.primary : colors.text.tertiary;

  return (
    <Pressable
      {...pressableProps}
      role="tab"
      accessibilityState={{ selected: isFocused }}
      style={styles.item}>
      <Icon color={color} size={NAVBAR_ICON_SIZE} strokeWidth={isFocused ? 2.5 : 2} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

/** The raised + in the navbar. Opens Add Task. */
function AddTaskButton({ isFocused, href, ...pressableProps }: Omit<TabTriggerSlotProps, 'ref'>) {
  return (
    <ElevatedButton
      {...pressableProps}
      accessibilityLabel="Add task"
      accessibilityState={{ selected: isFocused }}
      iconOnlySize={ADD_BUTTON_SIZE}
      icon={(color) => <Plus color={color} size={28} strokeWidth={3} />}
    />
  );
}

const ADD_BUTTON_SIZE = 48;

const styles = StyleSheet.create({
  tabs: {
    flex: 1,
  },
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
