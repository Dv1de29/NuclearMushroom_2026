import {
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  CircleDot,
  Plus,
  Shapes,
  UserRound,
  Users,
  Workflow,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import { selectTaskById } from '@/store/tasks/tasks.slice';
import { selectCurrentUser } from '@/store/user/user.slice';
import { updateTask } from '@/store/tasks/tasks.thunks';
import type { TaskPerson } from '@/types/task';
import { BackButton, PersonRow } from '@/ui-components';
import { formatDate } from '@/utils/date';

import { DelegateDrawer } from './components/delegate-drawer/DelegateDrawer';
import { EditableText } from './components/editable-text/EditableText';
import { HistoryPanel } from './components/history-panel/HistoryPanel';
import { StatusPicker } from './components/status-picker/StatusPicker';
import { TaskPropertyRow } from './components/task-property-row/TaskPropertyRow';

/** Participants listed by name; the rest are summed up as "+N participants". */
const MAX_LISTED_PARTICIPANTS = 3;

interface TaskPageProps {
  taskId: number;
}

/**
 * One task's details, shown as a modal (no navbar): title, properties (the last one opens
 * the history chain below them), then the description.
 */
export default function TaskPage({ taskId }: TaskPageProps) {
  const colors = useColors();
  const dispatch = useAppDispatch();
  const task = useAppSelector((state) => selectTaskById(state, taskId));
  const currentUser = useAppSelector(selectCurrentUser);
  const [isDelegateOpen, setIsDelegateOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  // Only participants can hand their place on the task to someone else.
  const isParticipant =
    !!currentUser && !!task?.participants.some((person) => person.id === currentUser.id);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <View style={styles.header}>
        <BackButton variant="close" />
      </View>

      {task ? (
        // iOS needs this to keep the text being typed above the keyboard; Android resizes itself.
        <KeyboardAvoidingView
          style={styles.container}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled">
            <EditableText
              // A new input per task, so its draft starts from that task's text.
              key={`title-${task.id}`}
              value={task.title}
              onSave={(title) => dispatch(updateTask({ id: task.id, changes: { title } }))}
              placeholder="Untitled"
              accessibilityLabel="Title"
              isSingleParagraph
              isRequired
              style={styles.title}
            />

            <View style={styles.properties}>
              <TaskPropertyRow icon={CalendarCheck} label="End Date">
                {formatDate(task.endDate, { withYear: true })}
              </TaskPropertyRow>
              <TaskPropertyRow icon={UserRound} label="Owner">
                <PersonRow name={task.owner.username} imageUrl={task.owner.imageUrl} />
              </TaskPropertyRow>
              <TaskPropertyRow icon={Users} label="Participants">
                {task.participants.length > 0 ? (
                  <ParticipantRows
                    participants={task.participants}
                    onDelegatePress={isParticipant ? () => setIsDelegateOpen(true) : undefined}
                  />
                ) : undefined}
              </TaskPropertyRow>
              <TaskPropertyRow icon={Shapes} label="Team">
                {task.teamName}
              </TaskPropertyRow>
              <TaskPropertyRow icon={CircleDot} label="Status">
                <StatusPicker
                  status={task.status}
                  onChange={(status) =>
                    dispatch(updateTask({ id: task.id, changes: { status } }))
                  }
                />
              </TaskPropertyRow>
              <TaskPropertyRow icon={CalendarDays} label="Start Date">
                {formatDate(task.startDate, { withYear: true })}
              </TaskPropertyRow>
              <TaskPropertyRow icon={Workflow} label="History">
                <Pressable
                  onPress={() => setIsHistoryOpen((isOpen) => !isOpen)}
                  accessibilityRole="button"
                  accessibilityLabel="Task history"
                  accessibilityState={{ expanded: isHistoryOpen }}
                  style={({ pressed }) => [styles.historyButton, pressed && styles.pressed]}>
                  <Text style={[styles.historyButtonText, { color: colors.text.interactive }]}>
                    {isHistoryOpen ? 'Hide chain' : 'View chain'}
                  </Text>
                  <ChevronDown
                    color={colors.text.interactive}
                    size={18}
                    style={{ transform: [{ rotate: isHistoryOpen ? '180deg' : '0deg' }] }}
                  />
                </Pressable>
              </TaskPropertyRow>
            </View>

            {isHistoryOpen && <HistoryPanel task={task} currentUserId={currentUser?.id} />}

            {/* Slides down as the history opens, and back up as it closes. */}
            <Animated.View layout={LinearTransition.duration(250)}>
              <View style={[styles.divider, { backgroundColor: colors.border.default }]} />

              <Text role="heading" style={[styles.sectionTitle, { color: colors.text.secondary }]}>
                Description
              </Text>
              <EditableText
                key={`description-${task.id}`}
                value={task.description}
                onSave={(description) =>
                  dispatch(updateTask({ id: task.id, changes: { description } }))
                }
                placeholder="Add a description…"
                accessibilityLabel="Description"
                style={styles.description}
              />
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <Text style={[styles.notFound, { color: colors.text.secondary }]}>Task not found.</Text>
      )}

      {task && isDelegateOpen && (
        <DelegateDrawer taskId={task.id} onClose={() => setIsDelegateOpen(false)} />
      )}
    </SafeAreaView>
  );
}

interface ParticipantRowsProps {
  participants: TaskPerson[];
  /** Shows a "Delegate" row at the end; leave out when the user isn't a participant. */
  onDelegatePress?: () => void;
}

/**
 * Up to 3 participants by name, then one "+N participants" row for the rest, then the
 * "Delegate" row if `onDelegatePress` is given.
 */
function ParticipantRows({ participants, onDelegatePress }: ParticipantRowsProps) {
  const listed = participants.slice(0, MAX_LISTED_PARTICIPANTS);
  const remaining = participants.length - listed.length;

  return (
    <>
      {listed.map((person) => (
        <PersonRow key={person.id} name={person.username} imageUrl={person.imageUrl} />
      ))}
      {remaining > 0 && (
        <PersonRow
          name={`+${remaining} ${remaining === 1 ? 'participant' : 'participants'}`}
          icon={UserRound}
        />
      )}
      {onDelegatePress && (
        <Pressable
          onPress={onDelegatePress}
          accessibilityRole="button"
          style={({ pressed }) => pressed && styles.pressed}>
          <PersonRow name="Delegate" icon={Plus} />
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
  },
  title: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '800',
    marginBottom: Spacing.four,
  },
  properties: {
    gap: Spacing.one,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.four,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    marginBottom: Spacing.two,
  },
  description: {
    fontSize: 16,
    lineHeight: 24,
    // Keeps an empty description easy to tap.
    minHeight: 24 * 3,
  },
  pressed: {
    opacity: 0.7,
  },
  historyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.half,
  },
  historyButtonText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  notFound: {
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
});
