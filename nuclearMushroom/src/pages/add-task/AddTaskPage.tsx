import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import { createTask } from '@/store/tasks/tasks.thunks';
import { selectAllTeams } from '@/store/teams/teams.slice';
import { selectCurrentUser } from '@/store/user/user.slice';
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUS_LABEL,
  TASK_STATUSES,
  type TaskPriority,
  type TaskStatus,
} from '@/types/task';
import { BackButton, DatePicker, ElevatedButton } from '@/ui-components';
import { toIsoDate } from '@/utils/date';

import { ChoiceChips } from './components/choice-chips/ChoiceChips';
import { FormField } from './components/form-field/FormField';

type FieldErrors = Partial<Record<'title' | 'team', string>>;

/**
 * Add Task, shown as a modal (no navbar): a plain form that creates a task.
 * On success the modal closes and the task shows in the lists and the calendar.
 */
export default function AddTaskPage() {
  const colors = useColors();
  const dispatch = useAppDispatch();
  const [today] = useState(() => toIsoDate(new Date()));

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const teams = useAppSelector(selectAllTeams);
  const me = useAppSelector(selectCurrentUser);
  // Preselect when there's only one team.
  const [teamId, setTeamId] = useState<number | null>(() =>
    teams.length === 1 ? teams[0].id : null,
  );
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = (): FieldErrors => {
    const found: FieldErrors = {};
    if (!title.trim()) found.title = 'Add a title.';
    if (teamId === null) found.team = 'Pick a team.';
    return found;
  };

  const team = teams.find((t) => t.id === teamId);
  // Anyone in the team but you can be assigned.
  const assignable = team?.members.filter((member) => member.id !== me?.id) ?? [];

  // People belong to a team, so changing team clears who's assigned.
  const changeTeam = (id: number) => {
    setTeamId(id);
    setAssigneeIds([]);
  };

  // The end date can't come before the start date, so moving the start past it moves it too.
  const changeStartDate = (isoDate: string) => {
    setStartDate(isoDate);
    if (endDate < isoDate) setEndDate(isoDate);
  };

  const submit = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0 || teamId === null) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await dispatch(
        createTask({
          title: title.trim(),
          description: description.trim(),
          teamId,
          assigneeIds,
          priority,
          status,
          startDate,
          endDate,
        }),
      ).unwrap();
      router.back();
    } catch (error) {
      if (__DEV__) console.warn('[add-task] createTask failed:', error);
      setSubmitError('Could not create the task. Try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <View style={styles.header}>
        <BackButton variant="close" />
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          New task
        </Text>
      </View>

      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <FormField
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder="What needs to be done?"
            error={errors.title}
            returnKeyType="next"
          />
          <FormField
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="Details, links, what done means…"
            multiline
          />
          <FormField label="Team" error={errors.team}>
            {teams.length > 0 ? (
              <ChoiceChips
                options={teams.map((t) => t.id)}
                labels={Object.fromEntries(teams.map((t) => [t.id, t.name]))}
                value={teamId}
                onChange={changeTeam}
              />
            ) : (
              <Text style={[styles.hint, { color: colors.text.tertiary }]}>
                You aren&apos;t in any team yet. Create one first.
              </Text>
            )}
          </FormField>
          {team && (
            <FormField label="Assign to">
              {assignable.length > 0 ? (
                <ChoiceChips
                  multiple
                  options={assignable.map((m) => m.id)}
                  labels={Object.fromEntries(assignable.map((m) => [m.id, m.username]))}
                  value={assigneeIds}
                  onChange={setAssigneeIds}
                />
              ) : (
                <Text style={[styles.hint, { color: colors.text.tertiary }]}>
                  No one else is in this team yet.
                </Text>
              )}
            </FormField>
          )}
          <FormField label="Priority">
            <ChoiceChips
              options={TASK_PRIORITIES}
              labels={TASK_PRIORITY_LABEL}
              value={priority}
              onChange={setPriority}
            />
          </FormField>
          <FormField label="Status">
            <ChoiceChips
              options={TASK_STATUSES}
              labels={TASK_STATUS_LABEL}
              value={status}
              onChange={setStatus}
            />
          </FormField>
          <FormField label="Start date">
            <DatePicker
              value={startDate}
              onChange={changeStartDate}
              accessibilityLabel="Start date"
            />
          </FormField>
          <FormField label="End date">
            <DatePicker
              value={endDate}
              onChange={setEndDate}
              minDate={startDate}
              accessibilityLabel="End date"
            />
          </FormField>

          {submitError && (
            <Text style={[styles.submitError, { color: colors.negative.text }]}>{submitError}</Text>
          )}
          <ElevatedButton onPress={submit} isLoading={isSubmitting} isFullWidth>
            Create task
          </ElevatedButton>
        </ScrollView>
      </KeyboardAvoidingView>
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
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  form: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.four,
  },
  hint: {
    fontSize: 15,
    lineHeight: 20,
  },
  submitError: {
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
  },
});
