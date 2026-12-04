import { useDelegateCandidates } from '@/hooks/use-delegate-candidates';
import { useAppDispatch } from '@/store';
import { delegateTask } from '@/store/tasks/tasks.thunks';
import type { TaskPerson } from '@/types/task';
import { PeoplePickerDrawer } from '@/ui-components';

interface DelegateDrawerProps {
  taskId: number;
  onClose: () => void;
}

/**
 * Bottom drawer to hand the current user's place on a task to other people: a checklist
 * of everyone the server says they can delegate to, then Cancel and Delegate.
 *
 * Mount it only while open: each opening starts with nothing picked and loads the list.
 */
export function DelegateDrawer({ taskId, onClose }: DelegateDrawerProps) {
  const dispatch = useAppDispatch();
  const { people, isLoading, error, retry } = useDelegateCandidates(taskId);

  const delegate = async (picked: TaskPerson[]) => {
    // Rejects with the message to show (the server's reason when it gives one).
    await dispatch(delegateTask({ taskId, people: picked })).unwrap();
    onClose();
  };

  return (
    <PeoplePickerDrawer
      title="Delegate to"
      people={people}
      isLoading={isLoading}
      error={error}
      onRetry={retry}
      emptyMessage="No one else can take this task."
      confirmLabel="Delegate"
      onConfirm={delegate}
      onClose={onClose}
    />
  );
}
