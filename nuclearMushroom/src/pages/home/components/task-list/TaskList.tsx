import { useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';

import { useColors } from '@/hooks/use-colors';
import type { Task } from '@/types/task';

import { PeopleTask } from '../people-task/PeopleTask';
import { styles } from './styles';

/** Tasks shown before See All is pressed. */
const COLLAPSED_COUNT = 5;

interface TaskListProps {
  /** Header text, e.g. "Ongoing". */
  title: string;
  tasks: Task[];
  /** Called with the pressed task. */
  onTaskPress?: (task: Task) => void;
}

/**
 * A titled list of task cards. Shows the first 5; See All expands to every task.
 *
 * Meant to sit inside the page's ScrollView, so the list doesn't scroll itself
 * (`scrollEnabled={false}`). Because of that it can't skip off-screen items the
 * way a full-screen FlatList does: expanded, it renders every task, in batches of 5.
 */
export function TaskList({ title, tasks, onTaskPress }: TaskListProps) {
  const colors = useColors();
  const [isExpanded, setIsExpanded] = useState(false);

  const canExpand = tasks.length > COLLAPSED_COUNT;
  const visibleTasks = isExpanded ? tasks : tasks.slice(0, COLLAPSED_COUNT);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          {title}
        </Text>
        {canExpand && (
          <Pressable
            onPress={() => setIsExpanded((value) => !value)}
            role="button"
            accessibilityLabel={isExpanded ? `Show fewer ${title} tasks` : `See all ${title} tasks`}
            hitSlop={8}>
            <Text style={[styles.seeAll, { color: colors.text.secondary }]}>
              {isExpanded ? 'Show Less' : 'See All'}
            </Text>
          </Pressable>
        )}
      </View>

      <FlatList
        data={visibleTasks}
        keyExtractor={(task) => task.id}
        renderItem={({ item }) => (
          <PeopleTask task={item} onPress={onTaskPress && (() => onTaskPress(item))} />
        )}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.text.tertiary }]}>No tasks yet.</Text>
        }
        scrollEnabled={false}
        initialNumToRender={COLLAPSED_COUNT}
        maxToRenderPerBatch={COLLAPSED_COUNT}
      />
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}
