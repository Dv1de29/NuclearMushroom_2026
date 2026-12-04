import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';

import { Avatar } from '../avatar';

interface PersonRowProps {
  /** The username, or any label such as "+3 participants". */
  name: string;
  imageUrl?: string;
  /** Shown in the circle instead of a photo, e.g. `Users` for a "+N" row. */
  icon?: LucideIcon;
}

/** A round photo with the username to its right. */
export function PersonRow({ name, imageUrl, icon }: PersonRowProps) {
  const colors = useColors();

  return (
    <View style={styles.row}>
      <Avatar name={name} imageUrl={imageUrl} icon={icon} size={28} />
      <Text numberOfLines={1} style={[styles.name, { color: colors.text.primary }]}>
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  name: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
  },
});
