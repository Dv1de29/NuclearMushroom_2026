import { Check } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useDelegateCandidates } from '@/hooks/use-delegate-candidates';
import { useAppDispatch } from '@/store';
import { delegateTask } from '@/store/tasks/tasks.thunks';
import type { TaskPerson } from '@/types/task';
import { Avatar, ElevatedButton } from '@/ui-components';

import { CHECKBOX_SIZE, styles } from './styles';

interface DelegateDrawerProps {
  taskId: number;
  onClose: () => void;
}

/**
 * Bottom drawer to hand the current user's place on a task to other people: a checklist
 * of everyone they can delegate to, then Cancel and Delegate.
 *
 * Mount it only while open: each opening starts with nothing picked and loads the list.
 */
export function DelegateDrawer({ taskId, onClose }: DelegateDrawerProps) {
  const colors = useColors();
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { people, isLoading, error, retry } = useDelegateCandidates(taskId);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const toggle = (personId: number) =>
    setSelectedIds((ids) =>
      ids.includes(personId) ? ids.filter((id) => id !== personId) : [...ids, personId],
    );

  const close = () => {
    // Don't drop a request halfway; it closes itself when it finishes.
    if (!isSubmitting) onClose();
  };

  const delegate = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const picked = people.filter((person) => selectedIds.includes(person.id));
      await dispatch(delegateTask({ taskId, people: picked })).unwrap();
      onClose();
    } catch (message) {
      setSubmitError(
        typeof message === 'string' ? message : 'Could not delegate the task. Try again.',
      );
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}>
      {/* Tapping above the drawer closes it, like Cancel. */}
      <Pressable style={styles.backdrop} onPress={close}>
        <Animated.View entering={SlideInDown.duration(250)}>
          {/* Swallows taps so they don't reach the backdrop. */}
          <Pressable
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface.top,
                paddingBottom: insets.bottom + Spacing.three,
              },
            ]}>
            <View style={[styles.handle, { backgroundColor: colors.border.strong }]} />
            <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
              Delegate to
            </Text>

            <ScrollView style={[styles.list, { maxHeight: window.height * 0.5 }]}>
              {isLoading ? (
                <ActivityIndicator color={colors.text.secondary} style={styles.message} />
              ) : error ? (
                <Pressable onPress={retry} accessibilityRole="button">
                  <Text style={[styles.message, { color: colors.text.secondary }]}>{error}</Text>
                  <Text style={[styles.retry, { color: colors.text.interactive }]}>Try again</Text>
                </Pressable>
              ) : people.length === 0 ? (
                <Text style={[styles.message, { color: colors.text.secondary }]}>
                  No one else can take this task.
                </Text>
              ) : (
                people.map((person) => (
                  <CandidateRow
                    key={person.id}
                    person={person}
                    isSelected={selectedIds.includes(person.id)}
                    onPress={() => toggle(person.id)}
                  />
                ))
              )}
            </ScrollView>

            {submitError && (
              <Text style={[styles.error, { color: colors.negative.text }]}>{submitError}</Text>
            )}

            <View style={styles.buttons}>
              <View style={styles.button}>
                <ElevatedButton
                  variant="destructive"
                  onPress={close}
                  disabled={isSubmitting}
                  isFullWidth>
                  Cancel
                </ElevatedButton>
              </View>
              <View style={styles.button}>
                <ElevatedButton
                  variant="positive"
                  onPress={delegate}
                  disabled={selectedIds.length === 0}
                  isLoading={isSubmitting}
                  isFullWidth>
                  Delegate
                </ElevatedButton>
              </View>
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

interface CandidateRowProps {
  person: TaskPerson;
  isSelected: boolean;
  onPress: () => void;
}

/** A checkbox, the person's round photo and name. The whole row toggles the checkbox. */
function CandidateRow({ person, isSelected, onPress }: CandidateRowProps) {
  const colors = useColors();

  return (
    <Pressable
      onPress={onPress}
      role="checkbox"
      accessibilityLabel={person.username}
      accessibilityState={{ checked: isSelected }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View
        style={[
          styles.checkbox,
          isSelected
            ? { backgroundColor: colors.positive.solid, borderColor: colors.positive.solid }
            : { borderColor: colors.border.strong },
        ]}>
        {isSelected && (
          <Check color={colors.positive.onSolid} size={CHECKBOX_SIZE - 8} strokeWidth={3} />
        )}
      </View>
      <Avatar name={person.username} imageUrl={person.imageUrl} size={32} />
      <Text numberOfLines={1} style={[styles.name, { color: colors.text.primary }]}>
        {person.username}
      </Text>
    </Pressable>
  );
}
