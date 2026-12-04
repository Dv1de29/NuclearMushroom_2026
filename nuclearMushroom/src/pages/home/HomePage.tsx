import { router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppSelector } from '@/store';
import { selectOngoingTasks, selectUpcomingTasks } from '@/store/tasks/tasks.slice';
import { selectCurrentUser } from '@/store/user/user.slice';
import type { Task } from '@/types/task';

import { HomeHeader } from './components/home-header/HomeHeader';
import { TaskList } from './components/task-list/TaskList';

/** Home: greeting and notifications at the top, then the task lists. */
export default function HomePage() {
  const colors = useColors();
  const user = useAppSelector(selectCurrentUser);
  const ongoingTasks = useAppSelector(selectOngoingTasks);
  const upcomingTasks = useAppSelector(selectUpcomingTasks);

  const openTask = (task: Task) =>
    router.push({ pathname: '/task/[taskId]', params: { taskId: task.id } });

  return (
    // No bottom edge: the navbar below already covers the bottom safe area.
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <HomeHeader
        username={user?.username}
        onNotificationsPress={() => router.navigate('/notifications')}
        style={styles.header}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <TaskList title="Ongoing" tasks={ongoingTasks} onTaskPress={openTask} />
        <TaskList title="Upcoming" tasks={upcomingTasks} onTaskPress={openTask} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.four,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.five,
  },
});
