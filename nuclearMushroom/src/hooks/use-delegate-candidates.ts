import { useEffect, useState } from 'react';

import { apiErrorMessage } from '@/services/api/api-error';
import { getDelegateCandidates } from '@/services/api/users.api';
import type { TaskPerson } from '@/types/task';

interface DelegateCandidates {
  people: TaskPerson[];
  isLoading: boolean;
  /** Set when loading failed; `retry` tries again. */
  error: string | null;
  retry: () => void;
}

/**
 * The people the current user can delegate `taskId` to, loaded when the calling
 * component mounts. Screen data, not shared state, so it isn't kept in Redux
 * (a React Query hook can replace this once that's added).
 */
export function useDelegateCandidates(taskId: number): DelegateCandidates {
  const [people, setPeople] = useState<TaskPerson[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Bumped by `retry` to load again.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCancelled = false;
    getDelegateCandidates(taskId)
      .then((result) => {
        if (!isCancelled) setPeople(result);
      })
      .catch((reason: unknown) => {
        if (!isCancelled) setError(apiErrorMessage(reason, 'Could not load people.'));
      })
      .finally(() => {
        if (!isCancelled) setIsLoading(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [taskId, attempt]);

  const retry = () => {
    setError(null);
    setIsLoading(true);
    setAttempt((n) => n + 1);
  };

  return { people, isLoading, error, retry };
}
