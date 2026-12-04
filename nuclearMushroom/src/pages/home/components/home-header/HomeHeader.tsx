import { Bell } from 'lucide-react-native';
import { Pressable, type StyleProp, Text, View, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

interface HomeHeaderProps {
  /** Shown as "Hi {username}". Without one, the greeting is "Hi there". */
  username?: string;
  onNotificationsPress: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Top of the Home page: the greeting on the left, the notifications bell on the right. */
export function HomeHeader({ username, onNotificationsPress, style }: HomeHeaderProps) {
  const colors = useColors();

  return (
    <View style={[styles.container, style]}>
      <Text
        role="heading"
        numberOfLines={1}
        style={[styles.greeting, { color: colors.text.primary }]}>
        Hi {username ?? 'there'}
      </Text>

      <Pressable
        onPress={onNotificationsPress}
        role="button"
        accessibilityLabel="Notifications"
        hitSlop={8}
        style={({ pressed }) => [
          styles.bellButton,
          { backgroundColor: colors.surface.underground },
          pressed && styles.pressed,
        ]}>
        <Bell color={colors.text.primary} size={22} />
      </Pressable>
    </View>
  );
}
