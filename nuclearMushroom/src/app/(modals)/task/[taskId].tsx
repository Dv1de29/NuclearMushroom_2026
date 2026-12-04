import { useLocalSearchParams } from 'expo-router';

import TaskPage from '@/pages/task/TaskPage';

/** Route `/task/:taskId` — a modal, opened by pressing a task card. */
export default function TaskRoute() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();
  return <TaskPage taskId={taskId} />;
}
