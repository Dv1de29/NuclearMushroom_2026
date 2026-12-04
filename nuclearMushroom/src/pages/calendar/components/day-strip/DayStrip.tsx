import { useRef } from 'react';
import { FlatList, Pressable, type StyleProp, Text, View, type ViewStyle } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import { daysInMonth, formatWeekday, isSameDay } from '@/utils/date';

import { DAY_ITEM_WIDTH, styles } from './styles';

interface DayStripProps {
  /** Any date in the month to show; every day of that month is in the strip. */
  month: Date;
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * A horizontal list of every day in a month: weekday name on top, day number in a
 * circle underneath. Opens with the selected day in the middle, and centers a day
 * when it's tapped.
 */
export function DayStrip({ month, selectedDate, onSelectDate, style }: DayStripProps) {
  const listRef = useRef<FlatList<Date>>(null);
  const days = Array.from(
    { length: daysInMonth(month) },
    (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
  );
  const selectedIndex = days.findIndex((day) => isSameDay(day, selectedDate));

  const centerOn = (index: number, animated: boolean) => {
    if (index < 0) return;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated });
  };

  return (
    <FlatList
      ref={listRef}
      // A new list per month, so each month opens on its selected day.
      key={`${month.getFullYear()}-${month.getMonth()}`}
      data={days}
      keyExtractor={(day) => day.toDateString()}
      horizontal
      showsHorizontalScrollIndicator={false}
      getItemLayout={(_, index) => ({
        length: DAY_ITEM_WIDTH,
        offset: DAY_ITEM_WIDTH * index,
        index,
      })}
      // Centering needs the list's width, which is known only after layout.
      onLayout={() => centerOn(selectedIndex, false)}
      role="radiogroup"
      style={style}
      renderItem={({ item, index }) => (
        <DayItem
          day={item}
          isSelected={index === selectedIndex}
          onPress={() => {
            onSelectDate(item);
            centerOn(index, true);
          }}
        />
      )}
    />
  );
}

interface DayItemProps {
  day: Date;
  isSelected: boolean;
  onPress: () => void;
}

function DayItem({ day, isSelected, onPress }: DayItemProps) {
  const colors = useColors();

  return (
    <Pressable
      onPress={onPress}
      role="radio"
      accessibilityLabel={day.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      })}
      accessibilityState={{ selected: isSelected }}
      style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
      <Text style={[styles.weekday, { color: colors.text.tertiary }]}>{formatWeekday(day)}</Text>
      <View
        style={[
          styles.circle,
          // Selected: a light circle on dark mode, a dark one on light mode.
          { backgroundColor: isSelected ? colors.text.primary : colors.surface.selected },
        ]}>
        <Text
          style={[
            styles.dayNumber,
            isSelected && styles.dayNumberSelected,
            { color: isSelected ? colors.text.inverted : colors.text.secondary },
          ]}>
          {day.getDate()}
        </Text>
      </View>
    </Pressable>
  );
}
