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
import type { TaskPerson } from '@/types/task';

import { Avatar } from '../avatar';
import { ElevatedButton } from '../elevated-button';
import { CHECKBOX_SIZE, styles } from './styles';

interface PeoplePickerDrawerProps {
  title: string;
  people: TaskPerson[];
  /** Ids ticked when it opens. */
  initialSelectedIds?: number[];
  isLoading?: boolean;
  /** Set when loading failed; shown with a "Try again" that calls `onRetry`. */
  error?: string | null;
  onRetry?: () => void;
  /** Shown when there's nobody to pick. */
  emptyMessage: string;
  /** Label of the green button. */
  confirmLabel: string;
  /** Lets the green button confirm with nobody ticked (e.g. to clear a choice). */
  canConfirmEmpty?: boolean;
  /**
   * Called with the ticked people. Return a promise to keep the drawer busy until it
   * settles; reject with a string to show it as the error, or anything else for a generic one.
   * Close the drawer from here (or `onClose`) when it succeeds.
   */
  onConfirm: (picked: TaskPerson[]) => void | Promise<void>;
  onClose: () => void;
}

/**
 * Bottom drawer with a checklist of people, then Cancel and a green confirm button.
 * Mount it only while open: each opening starts from `initialSelectedIds`.
 */
export function PeoplePickerDrawer({
  title,
  people,
  initialSelectedIds = [],
  isLoading = false,
  error = null,
  onRetry,
  emptyMessage,
  confirmLabel,
  canConfirmEmpty = false,
  onConfirm,
  onClose,
}: PeoplePickerDrawerProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();

  const [selectedIds, setSelectedIds] = useState<number[]>(initialSelectedIds);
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

  const confirm = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onConfirm(people.filter((person) => selectedIds.includes(person.id)));
    } catch (message) {
      setSubmitError(typeof message === 'string' ? message : 'Something went wrong. Try again.');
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
              {title}
            </Text>

            <ScrollView style={[styles.list, { maxHeight: window.height * 0.5 }]}>
              {isLoading ? (
                <ActivityIndicator color={colors.text.secondary} style={styles.message} />
              ) : error ? (
                <Pressable onPress={onRetry} disabled={!onRetry} accessibilityRole="button">
                  <Text style={[styles.message, { color: colors.text.secondary }]}>{error}</Text>
                  {onRetry && (
                    <Text style={[styles.retry, { color: colors.text.interactive }]}>Try again</Text>
                  )}
                </Pressable>
              ) : people.length === 0 ? (
                <Text style={[styles.message, { color: colors.text.secondary }]}>
                  {emptyMessage}
                </Text>
              ) : (
                people.map((person) => (
                  <PersonCheckRow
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
                  onPress={confirm}
                  disabled={!canConfirmEmpty && selectedIds.length === 0}
                  isLoading={isSubmitting}
                  isFullWidth>
                  {confirmLabel}
                </ElevatedButton>
              </View>
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

interface PersonCheckRowProps {
  person: TaskPerson;
  isSelected: boolean;
  onPress: () => void;
}

/** A checkbox, the person's round photo and name. The whole row toggles the checkbox. */
function PersonCheckRow({ person, isSelected, onPress }: PersonCheckRowProps) {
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
