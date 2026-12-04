import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import { formatMonthShort, formatMonthYear } from '@/utils/date';

import { styles } from './styles';

interface MonthPickerProps {
  /** The 1st of the month currently shown. */
  month: Date;
  /** Called with the 1st of the picked month. */
  onSelectMonth: (month: Date) => void;
}

/**
 * "August 2026 ⌄". Tapping it opens a panel with a year switcher and the 12 months;
 * picking a month closes it.
 */
export function MonthPicker({ month, onSelectMonth }: MonthPickerProps) {
  const colors = useColors();
  const [isOpen, setIsOpen] = useState(false);
  // The year browsed in the panel; it can differ from `month` until a month is picked.
  const [year, setYear] = useState(month.getFullYear());

  const open = () => {
    setYear(month.getFullYear());
    setIsOpen(true);
  };

  const pick = (monthIndex: number) => {
    onSelectMonth(new Date(year, monthIndex, 1));
    setIsOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${formatMonthYear(month)}, change month`}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}>
        <Text style={[styles.triggerText, { color: colors.text.primary }]}>
          {formatMonthYear(month)}
        </Text>
        <ChevronDown color={colors.text.tertiary} size={24} />
      </Pressable>

      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOpen(false)}>
        {/* Tapping outside the panel closes it. */}
        <Pressable style={styles.backdrop} onPress={() => setIsOpen(false)}>
          {/* Swallows taps so they don't reach the backdrop. */}
          <Pressable style={[styles.panel, { backgroundColor: colors.surface.top }]}>
            <View style={styles.yearRow}>
              <Pressable
                onPress={() => setYear(year - 1)}
                accessibilityLabel="Previous year"
                hitSlop={8}
                style={({ pressed }) => [styles.yearButton, pressed && styles.pressed]}>
                <ChevronLeft color={colors.text.primary} size={24} />
              </Pressable>
              <Text style={[styles.yearText, { color: colors.text.primary }]}>{year}</Text>
              <Pressable
                onPress={() => setYear(year + 1)}
                accessibilityLabel="Next year"
                hitSlop={8}
                style={({ pressed }) => [styles.yearButton, pressed && styles.pressed]}>
                <ChevronRight color={colors.text.primary} size={24} />
              </Pressable>
            </View>

            <View role="radiogroup" style={styles.grid}>
              {Array.from({ length: 12 }, (_, monthIndex) => {
                const isSelected =
                  year === month.getFullYear() && monthIndex === month.getMonth();
                return (
                  <View key={monthIndex} style={styles.month}>
                    <Pressable
                      onPress={() => pick(monthIndex)}
                      role="radio"
                      accessibilityState={{ selected: isSelected }}
                      style={({ pressed }) => [
                        styles.monthPill,
                        { backgroundColor: isSelected ? colors.text.primary : 'transparent' },
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.monthText,
                          isSelected && styles.monthTextSelected,
                          { color: isSelected ? colors.text.inverted : colors.text.secondary },
                        ]}>
                        {formatMonthShort(new Date(year, monthIndex, 1))}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
