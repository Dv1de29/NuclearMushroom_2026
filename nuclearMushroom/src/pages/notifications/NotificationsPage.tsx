import { router } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useNotifications } from '@/hooks/use-notifications';
import { useAppSelector } from '@/store';

import { NotificationCard } from './components/notification-card/NotificationCard';

/** The Notifications tab: what happened on your tasks, newest first. Tap one to open its task. */
export default function NotificationsPage() {
  const colors = useColors();
  const { notifications, isLoading, isRefreshing, error, refresh } = useNotifications();
  const tasks = useAppSelector((state) => state.tasks.entities);

  const header = (
    <View style={styles.header}>
      <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
        Your notifications
      </Text>
    </View>
  );

  return (
    <SafeAreaView
      // No bottom edge: the navbar below already covers the bottom safe area.
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <FlatList
        data={notifications}
        keyExtractor={(notification) => String(notification.id)}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refresh}
            tintColor={colors.text.secondary}
          />
        }
        renderItem={({ item }) => {
          const task = tasks[item.taskId];
          return (
            <NotificationCard
              notification={item}
              taskTitle={task?.title}
              onPress={
                task
                  ? () => router.push({ pathname: '/task/[taskId]', params: { taskId: task.id } })
                  : undefined
              }
            />
          );
        }}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator color={colors.text.secondary} style={styles.message} />
          ) : error ? (
            <Pressable onPress={refresh} accessibilityRole="button">
              <Text style={[styles.message, { color: colors.text.secondary }]}>{error}</Text>
              <Text style={[styles.retry, { color: colors.text.interactive }]}>Try again</Text>
            </Pressable>
          ) : (
            <Text style={[styles.message, { color: colors.text.secondary }]}>
              No notifications yet.
            </Text>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.five,
  },
  header: {
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  separator: {
    height: Spacing.two,
  },
  message: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: Spacing.five,
  },
  retry: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: Spacing.two,
  },
});
