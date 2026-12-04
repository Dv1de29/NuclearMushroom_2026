import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

interface TaskPropertyRowProps {
  icon: LucideIcon;
  label: string;
  /** Plain text, or any element (people, a status tag). Nothing shows "Empty". */
  children?: ReactNode;
}

/** One property of a task: icon and label on the left, the value on the right. */
export function TaskPropertyRow({ icon: Icon, label, children }: TaskPropertyRowProps) {
  const colors = useColors();
  const isEmpty = children === undefined || children === null || children === '';

  return (
    <View style={styles.row}>
      <View style={styles.label}>
        <Icon color={colors.text.tertiary} size={20} />
        <Text numberOfLines={1} style={[styles.labelText, { color: colors.text.secondary }]}>
          {label}
        </Text>
      </View>

      <View style={styles.value}>
        {isEmpty ? (
          <Text style={[styles.valueText, { color: colors.text.tertiary }]}>Empty</Text>
        ) : typeof children === 'string' ? (
          <Text style={[styles.valueText, { color: colors.text.primary }]}>{children}</Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}
