import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppSelector } from '@/store';
import { selectTasksOnDay } from '@/store/tasks/tasks.slice';
import type { Task } from '@/types/task';
import { isSameMonth, startOfDay, startOfMonth, toIsoDate } from '@/utils/date';

import { DayStrip } from './components/day-strip/DayStrip';
import { DayTasks } from './components/day-tasks/DayTasks';
import { MonthPicker } from './components/month-picker/MonthPicker';

/**
 * Calendar: the month picker, every day of that month in a horizontal strip, then the
 * tasks running on the selected day.
 */
export default function CalendarPage() {
  const colors = useColors();
  // Read once on mount, so the selection doesn't move if the app stays open past midnight.
  const [today] = useState(() => startOfDay(new Date()));
  const [month, setMonth] = useState(() => startOfMonth(today));
  const [selectedDate, setSelectedDate] = useState(today);
  const dayTasks = useAppSelector((state) => selectTasksOnDay(state, toIsoDate(selectedDate)));

  const openTask = (task: Task) =>
    router.push({ pathname: '/task/[taskId]', params: { taskId: task.id } });

  // Another month selects its 1st day; coming back to this month selects today again.
  const changeMonth = (newMonth: Date) => {
    setMonth(newMonth);
    setSelectedDate(isSameMonth(newMonth, today) ? today : newMonth);
  };

  return (
    // No bottom edge: the navbar below already covers the bottom safe area.
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <MonthPicker month={month} onSelectMonth={changeMonth} />
        </View>

        {/* Edge to edge, so the days scroll off both sides of the screen. */}
        <DayStrip month={month} selectedDate={selectedDate} onSelectDate={setSelectedDate} />

        <View style={styles.section}>
          <DayTasks day={selectedDate} tasks={dayTasks} onTaskPress={openTask} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.four,
  },
  header: {
    paddingHorizontal: Spacing.four,
  },
  section: {
    paddingHorizontal: Spacing.four,
  },
});
