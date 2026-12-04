import { router } from 'expo-router';
import {
  CalendarCheck,
  CalendarDays,
  CircleDot,
  Shapes,
  UserRound,
  Users,
} from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import { createTask } from '@/store/tasks/tasks.thunks';
import { selectTeamById } from '@/store/teams/teams.slice';
import { selectCurrentUser } from '@/store/user/user.slice';
import type { TaskPerson, TaskStatus } from '@/types/task';
import {
  BackButton,
  DatePicker,
  EditableText,
  ElevatedButton,
  ParticipantRows,
  PeoplePickerDrawer,
  PersonRow,
  StatusPicker,
  TaskPropertyRow,
} from '@/ui-components';
import { toIsoDate } from '@/utils/date';

/**
 * Add Task, shown as a modal (no navbar). Looks like the task page of a task that
 * doesn't exist yet: an empty title and description, you as owner and participant,
 * your team, status To do, and today as both dates (pick others in their rows).
 *
 * Delegate picks who gets it instead of you: team members ranked the same as you or
 * lower. Pick nobody and you keep it. Save needs a title and a description; on success
 * the modal closes.
 */
export default function AddTaskPage() {
  const colors = useColors();
  const dispatch = useAppDispatch();
  const [today] = useState(() => toIsoDate(new Date()));
  const me = useAppSelector(selectCurrentUser);
  const team = useAppSelector((state) =>
    me?.teamId == null ? undefined : selectTeamById(state, me.teamId),
  );

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  // Who gets the task instead of you; empty means you keep it.
  const [delegates, setDelegates] = useState<TaskPerson[]>([]);
  const [isDelegateOpen, setIsDelegateOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const canSave = title.trim() !== '' && description.trim() !== '' && !!team;

  const meAsPerson: TaskPerson | null = me
    ? { id: me.id, username: me.username, imageUrl: me.imageUrl || undefined }
    : null;
  const participants = delegates.length > 0 ? delegates : meAsPerson ? [meAsPerson] : [];

  // Like delegating: team members ranked the same as you or lower (a bigger role number),
  // with E2EE keys set up, since the task key is locked for them.
  const myRole = team?.members.find((member) => member.id === me?.id)?.role;
  const candidates: TaskPerson[] =
    team && myRole !== undefined
      ? team.members
          .flatMap((member) =>
            member.id !== me?.id && member.role >= myRole && member.publicKey
              ? [{ id: member.id, username: member.username, publicKey: member.publicKey }]
              : [],
          )
          .sort((a, b) => a.username.localeCompare(b.username))
      : [];

  // The end date can't come before the start date, so moving the start past it moves it too.
  const changeStartDate = (isoDate: string) => {
    setStartDate(isoDate);
    if (endDate < isoDate) setEndDate(isoDate);
  };

  const save = async () => {
    if (!canSave) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await dispatch(
        createTask({
          title: title.trim(),
          description: description.trim(),
          priority: 'medium',
          status,
          startDate,
          endDate,
          assigneeIds: delegates.map((person) => person.id),
        }),
      ).unwrap();
      router.back();
    } catch (error) {
      if (__DEV__) console.warn('[add-task] createTask failed:', error);
      setSaveError('Could not create the task. Try again.');
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <View style={styles.header}>
        <BackButton variant="close" />
        <ElevatedButton
          onPress={save}
          disabled={!canSave}
          isLoading={isSaving}
          faceHeight={40}
          accessibilityHint="Needs a title and a description">
          Save
        </ElevatedButton>
      </View>

      {/* iOS needs this to keep the text being typed above the keyboard; Android resizes itself. */}
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled">
          <EditableText
            value={title}
            onSave={setTitle}
            onChangeText={setTitle}
            placeholder="Task title"
            accessibilityLabel="Title"
            isSingleParagraph
            style={styles.title}
          />

          {!team && (
            <Text style={[styles.notice, { color: colors.negative.text }]}>
              You aren&apos;t in a team yet, so you can&apos;t create tasks. Ask a team owner to
              add you.
            </Text>
          )}

          <View style={styles.properties}>
            <TaskPropertyRow icon={CalendarCheck} label="End Date">
              <DatePicker
                variant="inline"
                value={endDate}
                onChange={setEndDate}
                minDate={startDate}
                accessibilityLabel="End date"
              />
            </TaskPropertyRow>
            <TaskPropertyRow icon={UserRound} label="Owner">
              {me ? <PersonRow name={me.username} imageUrl={me.imageUrl || undefined} /> : undefined}
            </TaskPropertyRow>
            <TaskPropertyRow icon={Users} label="Participants">
              {participants.length > 0 ? (
                <ParticipantRows
                  participants={participants}
                  onDelegatePress={team ? () => setIsDelegateOpen(true) : undefined}
                />
              ) : undefined}
            </TaskPropertyRow>
            <TaskPropertyRow icon={Shapes} label="Team">
              {team?.name}
            </TaskPropertyRow>
            <TaskPropertyRow icon={CircleDot} label="Status">
              <StatusPicker status={status} onChange={setStatus} />
            </TaskPropertyRow>
            <TaskPropertyRow icon={CalendarDays} label="Start Date">
              <DatePicker
                variant="inline"
                value={startDate}
                onChange={changeStartDate}
                accessibilityLabel="Start date"
              />
            </TaskPropertyRow>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border.default }]} />

          <Text role="heading" style={[styles.sectionTitle, { color: colors.text.secondary }]}>
            Description
          </Text>
          <EditableText
            value={description}
            onSave={setDescription}
            onChangeText={setDescription}
            placeholder="What needs to be done? Links, notes, what done means…"
            accessibilityLabel="Description"
            style={styles.description}
          />

          {saveError && (
            <Text style={[styles.message, { color: colors.negative.text }]}>{saveError}</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {isDelegateOpen && (
        <PeoplePickerDrawer
          title="Delegate to"
          people={candidates}
          initialSelectedIds={delegates.map((person) => person.id)}
          emptyMessage="No one in your team can take this task."
          confirmLabel="Delegate"
          // Ticking nobody puts the task back on you.
          canConfirmEmpty
          onConfirm={(picked) => {
            setDelegates(picked);
            setIsDelegateOpen(false);
          }}
          onClose={() => setIsDelegateOpen(false)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  notice: {
    fontSize: 15,
    lineHeight: 20,
    marginBottom: Spacing.three,
  },
  message: {
    fontSize: 15,
    lineHeight: 20,
    marginTop: Spacing.four,
  },
});
