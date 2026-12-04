import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { useColors } from '@/hooks/use-colors';
import { MAX_TASK_DELEGATIONS, type Task } from '@/types/task';

import { HistoryChain } from '../history-chain/HistoryChain';
import { styles } from './styles';

interface HistoryPanelProps {
  task: Task;
  /** Shown as "You" in the chain. */
  currentUserId?: number;
}

/**
 * The task's history chain in a card that slides down when it opens and back up when it
 * closes. Mount it only while open, right under the History row.
 */
export function HistoryPanel({ task, currentUserId }: HistoryPanelProps) {
  const colors = useColors();
  const hasDelegationsLeft = task.delegationCount < MAX_TASK_DELEGATIONS;

  return (
    <Animated.View
      entering={FadeInUp.duration(250)}
      exiting={FadeOutUp.duration(200)}
      style={[styles.panel, { backgroundColor: colors.surface.underground }]}>
      <View
        style={[
          styles.counter,
          {
            backgroundColor: hasDelegationsLeft ? colors.surface.background : colors.caution.surface,
          },
        ]}>
        <Text
          style={[
            styles.counterText,
            { color: hasDelegationsLeft ? colors.text.secondary : colors.caution.text },
          ]}>
          {task.delegationCount}/{MAX_TASK_DELEGATIONS} delegations
        </Text>
      </View>
      <HistoryChain task={task} currentUserId={currentUserId} />
    </Animated.View>
  );
}
