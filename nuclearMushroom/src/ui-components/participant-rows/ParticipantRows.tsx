import { Plus, UserRound } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';

import type { TaskPerson } from '@/types/task';

import { PersonRow } from '../person-row';

/** Participants listed by name; the rest are summed up as "+N participants". */
const MAX_LISTED_PARTICIPANTS = 3;

interface ParticipantRowsProps {
  participants: TaskPerson[];
  /** Shows a "Delegate" row at the end; leave out when the user isn't a participant. */
  onDelegatePress?: () => void;
}

/**
 * Up to 3 participants by name, then one "+N participants" row for the rest, then the
 * "Delegate" row if `onDelegatePress` is given.
 */
export function ParticipantRows({ participants, onDelegatePress }: ParticipantRowsProps) {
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
  pressed: {
    opacity: 0.7,
  },
});
