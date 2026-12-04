import {
  CalendarCheck,
  CalendarDays,
  CircleDot,
  Shapes,
  UserRound,
  Users,
} from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppSelector } from '@/store';
import { selectTaskById } from '@/store/tasks/tasks.slice';
import type { TaskPerson } from '@/types/task';
import { BackButton, PersonRow, StatusTag } from '@/ui-components';
import { formatDate } from '@/utils/date';

import { TaskPropertyRow } from './components/task-property-row/TaskPropertyRow';

/** Participants listed by name; the rest are summed up as "+N participants". */
const MAX_LISTED_PARTICIPANTS = 3;

interface TaskPageProps {
  taskId: string;
}

/** One task's details, shown as a modal (no navbar): title, properties, then the description. */
export default function TaskPage({ taskId }: TaskPageProps) {
  const colors = useColors();
  const task = useAppSelector((state) => selectTaskById(state, taskId));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <View style={styles.header}>
        <BackButton variant="close" />
      </View>

      {task ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
            {task.title}
          </Text>

          <View style={styles.properties}>
            <TaskPropertyRow icon={CalendarCheck} label="End Date">
              {formatDate(task.endDate, { withYear: true })}
            </TaskPropertyRow>
            <TaskPropertyRow icon={UserRound} label="Owner">
              <PersonRow name={task.owner.username} imageUrl={task.owner.imageUrl} />
            </TaskPropertyRow>
            <TaskPropertyRow icon={Users} label="Participants">
              {task.participants.length > 0 ? (
                <ParticipantRows participants={task.participants} />
              ) : undefined}
            </TaskPropertyRow>
            <TaskPropertyRow icon={Shapes} label="Team">
              {task.teamName}
            </TaskPropertyRow>
            <TaskPropertyRow icon={CircleDot} label="Status">
              <StatusTag status={task.status} />
            </TaskPropertyRow>
            <TaskPropertyRow icon={CalendarDays} label="Start Date">
              {formatDate(task.startDate, { withYear: true })}
            </TaskPropertyRow>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border.default }]} />

          <Text role="heading" style={[styles.sectionTitle, { color: colors.text.secondary }]}>
            Description
          </Text>
          <Text style={[styles.description, { color: colors.text.primary }]}>
            {task.description}
          </Text>
        </ScrollView>
      ) : (
        <Text style={[styles.notFound, { color: colors.text.secondary }]}>Task not found.</Text>
      )}
    </SafeAreaView>
  );
}

/** Up to 3 participants by name, then one "+N participants" row for the rest. */
function ParticipantRows({ participants }: { participants: TaskPerson[] }) {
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
  },
  notFound: {
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
});
