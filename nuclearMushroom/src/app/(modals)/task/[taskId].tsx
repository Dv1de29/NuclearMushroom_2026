import { useLocalSearchParams } from 'expo-router';

import TaskPage from '@/pages/task/TaskPage';

/** Route `/task/:taskId` — a modal, opened by pressing a task card. */
export default function TaskRoute() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();
  // URL params are strings; ids are numbers (a bad one shows "Task not found").
  return <TaskPage taskId={Number(taskId)} />;
}
