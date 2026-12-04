import { Check } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { TASK_STATUSES, type TaskStatus } from '@/types/task';
import { StatusTag } from '@/ui-components';

import { MENU_HEIGHT_ESTIMATE, MENU_OFFSET, MENU_WIDTH, styles } from './styles';

interface StatusPickerProps {
  status: TaskStatus;
  onChange: (status: TaskStatus) => void;
}

/** Where the tag sits on screen, measured when it's pressed. */
interface Anchor {
  x: number;
  y: number;
  height: number;
}

/**
 * The task's status tag. Pressing it opens a small menu just under the tag with every
 * status; picking one calls `onChange` and closes the menu. Tapping outside closes it too.
 */
export function StatusPicker({ status, onChange }: StatusPickerProps) {
  const colors = useColors();
  const window = useWindowDimensions();
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  const open = () => {
    triggerRef.current?.measureInWindow((x, y, _width, height) => setAnchor({ x, y, height }));
  };
  const close = () => setAnchor(null);

  const pick = (newStatus: TaskStatus) => {
    if (newStatus !== status) onChange(newStatus);
    close();
  };

  // Under the tag, or above it when it would run off the bottom; never off the right edge.
  const menuPosition = anchor && {
    top:
      anchor.y + anchor.height + MENU_OFFSET + MENU_HEIGHT_ESTIMATE > window.height
        ? anchor.y - MENU_OFFSET - MENU_HEIGHT_ESTIMATE
        : anchor.y + anchor.height + MENU_OFFSET,
    left: Math.min(anchor.x, window.width - MENU_WIDTH - Spacing.three),
  };

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel="Change status"
        accessibilityState={{ expanded: anchor !== null }}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}>
        <StatusTag status={status} />
      </Pressable>

      <Modal
        visible={anchor !== null}
        transparent
        animationType="fade"
        // Draw under the status bar too, so the measured window position lines up.
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />

        {menuPosition && (
          <View
            role="menu"
            style={[
              styles.menu,
              menuPosition,
              { backgroundColor: colors.surface.top, borderColor: colors.border.default },
            ]}>
            {TASK_STATUSES.map((option) => {
              const isCurrent = option === status;
              return (
                <Pressable
                  key={option}
                  onPress={() => pick(option)}
                  role="menuitem"
                  accessibilityState={{ selected: isCurrent }}
                  style={({ pressed }) => [
                    styles.option,
                    pressed && { backgroundColor: colors.surface.background },
                  ]}>
                  <StatusTag status={option} />
                  {isCurrent && <Check color={colors.text.secondary} size={18} />}
                </Pressable>
              );
            })}
          </View>
        )}
      </Modal>
    </>
  );
}
