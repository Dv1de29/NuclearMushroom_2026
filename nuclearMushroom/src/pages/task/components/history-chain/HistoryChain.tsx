import { ArrowRight, Check, Users } from 'lucide-react-native';
import { ScrollView, Text, View } from 'react-native';
import Svg, { G, Path, Polygon } from 'react-native-svg';

import { useColors } from '@/hooks/use-colors';
import type { SemanticColors } from '@/theme/colors';
import type { Task, TaskPerson } from '@/types/task';
import { Avatar } from '@/ui-components';
import { formatShortDateTime } from '@/utils/date';

import { type ChainNode, layoutHistoryChain } from './layout';
import {
  AVATAR_SIZE,
  COLUMN_PITCH,
  EDGE_START,
  NODE_HEIGHT,
  NODE_WIDTH,
  ROW_HEIGHT,
  styles,
} from './styles';

interface HistoryChainProps {
  task: Task;
  /** Shown as "You" in the chain. */
  currentUserId?: number;
}

/**
 * How a task went from person to person: a tree with the owner on top and an arrow to
 * everyone who received it (branching when it went to several people), then the same
 * hand-offs as a dated list.
 */
export function HistoryChain({ task, currentUserId }: HistoryChainProps) {
  const colors = useColors();
  const layout = layoutHistoryChain(task.owner, task.handoffs);
  const isDone = task.status === 'done';

  const width = layout.columns * COLUMN_PITCH - (COLUMN_PITCH - NODE_WIDTH);
  const height = (layout.rows - 1) * ROW_HEIGHT + NODE_HEIGHT;
  const centerX = (node: ChainNode) => node.column * COLUMN_PITCH + NODE_WIDTH / 2;
  const nodesByKey = new Map(layout.nodes.map((node) => [node.key, node]));
  const nameOf = (person: TaskPerson) => (person.id === currentUserId ? 'You' : person.username);

  const steps = task.handoffs.filter((step) => step.assignedBy !== undefined);

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.plotScroll}>
        <View style={{ width, height }}>
          <Svg
            width={width}
            height={height}
            style={styles.edges}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            {layout.edges.map(({ from, to }) => {
              const parent = nodesByKey.get(from)!;
              const child = nodesByKey.get(to)!;
              const x1 = centerX(parent);
              const y1 = parent.depth * ROW_HEIGHT + EDGE_START;
              const x2 = centerX(child);
              const y2 = child.depth * ROW_HEIGHT - 3;
              const midY = (y1 + y2) / 2;
              const stroke = child.isWorking
                ? isDone
                  ? colors.positive.solid
                  : colors.accent.solid
                : colors.border.strong;
              return (
                <G key={`${from}-${to}`}>
                  <Path
                    d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2 - 5}`}
                    stroke={stroke}
                    strokeWidth={2}
                    fill="none"
                  />
                  <Polygon
                    points={`${x2 - 5},${y2 - 7} ${x2 + 5},${y2 - 7} ${x2},${y2}`}
                    fill={stroke}
                  />
                </G>
              );
            })}
          </Svg>

          {layout.nodes.map((node) => (
            <ChainPerson
              key={node.key}
              node={node}
              name={nameOf(node.person)}
              isDone={isDone}
              isCompleter={isDone && task.completedBy?.id === node.person.id}
              colors={colors}
              left={node.column * COLUMN_PITCH}
              top={node.depth * ROW_HEIGHT}
            />
          ))}
        </View>
      </ScrollView>

      {steps.length > 0 || task.completedBy ? (
        <View style={styles.timeline}>
          {steps.map((step) => (
            <View key={step.id} style={styles.timelineRow}>
              <Text numberOfLines={1} style={[styles.timelineText, { color: colors.text.primary }]}>
                {nameOf(step.assignedBy!)}
              </Text>
              <ArrowRight color={colors.text.tertiary} size={14} />
              <Text numberOfLines={1} style={[styles.timelineText, { color: colors.text.primary }]}>
                {nameOf(step.assignee)}
                {step.isViaGroup ? ' (group)' : ''}
              </Text>
              <Text style={[styles.timelineTime, { color: colors.text.tertiary }]}>
                {formatShortDateTime(step.createdAt)}
              </Text>
            </View>
          ))}
          {isDone && task.completedBy && (
            <View style={styles.timelineRow}>
              <Check color={colors.positive.text} size={14} />
              <Text numberOfLines={1} style={[styles.timelineText, { color: colors.positive.text }]}>
                Completed by {nameOf(task.completedBy)}
              </Text>
              {task.completedAt && (
                <Text style={[styles.timelineTime, { color: colors.text.tertiary }]}>
                  {formatShortDateTime(task.completedAt)}
                </Text>
              )}
            </View>
          )}
        </View>
      ) : (
        <Text style={[styles.empty, { color: colors.text.tertiary }]}>
          Not handed to anyone yet.
        </Text>
      )}
    </View>
  );
}

interface ChainPersonProps {
  node: ChainNode;
  name: string;
  isDone: boolean;
  isCompleter: boolean;
  colors: SemanticColors;
  left: number;
  top: number;
}

/** One person in the tree: ringed photo, name, and where they stand on the task. */
function ChainPerson({ node, name, isDone, isCompleter, colors, left, top }: ChainPersonProps) {
  const { caption, captionColor, ringColor } = describe(node, isDone, isCompleter, colors);

  return (
    <View
      style={[styles.node, { left, top }]}
      accessible
      accessibilityLabel={`${name}, ${caption}${node.isViaGroup ? ', via group' : ''}`}>
      <View style={[styles.ring, { borderColor: ringColor }]}>
        <Avatar name={node.person.username} imageUrl={node.person.imageUrl} size={AVATAR_SIZE} />
        {isCompleter && (
          <View
            style={[
              styles.badge,
              { backgroundColor: colors.positive.solid, borderColor: colors.surface.background },
            ]}>
            <Check color={colors.positive.onSolid} size={10} strokeWidth={3} />
          </View>
        )}
      </View>
      <Text numberOfLines={1} style={[styles.name, { color: colors.text.primary }]}>
        {name}
      </Text>
      <View style={styles.captionRow}>
        {node.isViaGroup && <Users color={captionColor} size={11} />}
        <Text numberOfLines={1} style={[styles.caption, { color: captionColor }]}>
          {caption}
        </Text>
      </View>
    </View>
  );
}

function describe(node: ChainNode, isDone: boolean, isCompleter: boolean, colors: SemanticColors) {
  if (isCompleter) {
    return { caption: 'Completed', captionColor: colors.positive.text, ringColor: colors.positive.solid };
  }
  if (node.isWorking) {
    return isDone
      ? { caption: 'Done', captionColor: colors.positive.text, ringColor: colors.positive.solid }
      : { caption: 'Working', captionColor: colors.accent.text, ringColor: colors.accent.solid };
  }
  if (node.isOwner) {
    return { caption: 'Owner', captionColor: colors.text.secondary, ringColor: colors.border.strong };
  }
  return { caption: 'Passed on', captionColor: colors.text.tertiary, ringColor: colors.border.default };
}
