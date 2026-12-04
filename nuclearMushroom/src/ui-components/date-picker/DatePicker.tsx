import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import {
  addDays,
  daysInMonth,
  formatDate,
  formatMonthYear,
  isSameDay,
  parseIsoDate,
  startOfMonth,
  toIsoDate,
} from '@/utils/date';

import { styles } from './styles';

/** Weeks start on Monday. */
const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface DatePickerProps {
  /** The picked day, as an ISO date (`2026-08-25`). */
  value: string;
  /** Called with the tapped day as an ISO date. */
  onChange: (isoDate: string) => void;
  /** Earliest day that can be picked (ISO date); earlier days are greyed out. */
  minDate?: string;
  /** Read by screen readers, e.g. "Start date". */
  accessibilityLabel?: string;
  /**
   * - `field`: a bordered field with a calendar icon, for forms (default)
   * - `inline`: just the date as text, for a property row like the task page's
   */
  variant?: 'field' | 'inline';
}

/**
 * A field showing the picked day ("August 25, 2026"). Pressing it opens a month
 * calendar; tapping a day picks it and closes the calendar.
 */
export function DatePicker({
  value,
  onChange,
  minDate,
  accessibilityLabel,
  variant = 'field',
}: DatePickerProps) {
  const colors = useColors();
  const [isOpen, setIsOpen] = useState(false);
  // The month shown in the calendar; can be browsed away from the picked day.
  const [month, setMonth] = useState(() => startOfMonth(parseIsoDate(value)));

  const open = () => {
    setMonth(startOfMonth(parseIsoDate(value)));
    setIsOpen(true);
  };

  const pick = (day: Date) => {
    onChange(toIsoDate(day));
    setIsOpen(false);
  };

  const selected = parseIsoDate(value);
  const min = minDate ? parseIsoDate(minDate) : null;
  const canGoBack = !min || startOfMonth(min) < month;

  // Blank cells before the 1st so it lands on its weekday (Monday = column 0).
  const leadingBlanks = (month.getDay() + 6) % 7;
  const cells: (Date | null)[] = [
    ...Array<null>(leadingBlanks).fill(null),
    ...Array.from({ length: daysInMonth(month) }, (_, i) => addDays(month, i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  return (
    <>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel ?? 'Date'}: ${formatDate(value, { withYear: true })}`}
        style={({ pressed }) => [
          variant === 'field'
            ? [
                styles.trigger,
                { backgroundColor: colors.surface.top, borderColor: colors.border.default },
              ]
            : styles.inlineTrigger,
          pressed && styles.pressed,
        ]}>
        {variant === 'field' && <CalendarDays color={colors.text.tertiary} size={20} />}
        <Text
          style={[
            variant === 'field' ? styles.triggerText : styles.inlineText,
            { color: colors.text.primary },
          ]}>
          {formatDate(value, { withYear: true })}
        </Text>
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
            <View style={styles.monthRow}>
              <Pressable
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
                disabled={!canGoBack}
                accessibilityLabel="Previous month"
                hitSlop={8}
                style={({ pressed }) => [
                  styles.navButton,
                  !canGoBack && styles.navButtonDisabled,
                  pressed && styles.pressed,
                ]}>
                <ChevronLeft color={colors.text.primary} size={24} />
              </Pressable>
              <Text style={[styles.monthText, { color: colors.text.primary }]}>
                {formatMonthYear(month)}
              </Text>
              <Pressable
                onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
                accessibilityLabel="Next month"
                hitSlop={8}
                style={({ pressed }) => [styles.navButton, pressed && styles.pressed]}>
                <ChevronRight color={colors.text.primary} size={24} />
              </Pressable>
            </View>

            <View style={styles.week}>
              {WEEKDAY_INITIALS.map((initial, i) => (
                <View key={i} style={styles.weekdayCell}>
                  <Text style={[styles.weekdayText, { color: colors.text.tertiary }]}>
                    {initial}
                  </Text>
                </View>
              ))}
            </View>

            {weeks.map((week, weekIndex) => (
              <View key={weekIndex} style={styles.week}>
                {week.map((day, dayIndex) => {
                  if (!day) return <View key={dayIndex} style={styles.dayCell} />;
                  const isSelected = isSameDay(day, selected);
                  const isDisabled = min !== null && day < min;
                  return (
                    <Pressable
                      key={dayIndex}
                      onPress={() => pick(day)}
                      disabled={isDisabled}
                      accessibilityLabel={formatDate(toIsoDate(day), { withYear: true })}
                      accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                      style={({ pressed }) => [
                        styles.dayCell,
                        isSelected && { backgroundColor: colors.text.primary },
                        isDisabled && styles.dayDisabled,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.dayText,
                          isSelected && styles.dayTextSelected,
                          { color: isSelected ? colors.text.inverted : colors.text.primary },
                        ]}>
                        {day.getDate()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
