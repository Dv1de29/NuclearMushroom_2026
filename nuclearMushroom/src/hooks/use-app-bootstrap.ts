import { useEffect, useState } from 'react';

import { setSessionExpiredListener } from '@/services/api/client';
import { useAppDispatch } from '@/store';
import { handleSessionExpiredThunk, hydrateAuthSession } from '@/store/auth/auth.thunks';
import { fetchTasks } from '@/store/tasks/tasks.thunks';

/**
 * Runs the app's startup work once and reports when it's done:
 * 1. Wires the API client's session-expired callback to reset Redux auth state.
 * 2. Rehydrates the session securely by verifying `expo-secure-store`.
 * 3. Fetches tasks only when a valid authenticated session is present.
 */
export function useAppBootstrap(): { isReady: boolean } {
  const dispatch = useAppDispatch();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    setSessionExpiredListener(() => {
      dispatch(handleSessionExpiredThunk());
    });

    const bootstrap = async () => {
      const isAuthenticated = await dispatch(hydrateAuthSession());
      if (!isAuthenticated) {
        return;
      }

      const tasksResult = await dispatch(fetchTasks());
      if (__DEV__ && fetchTasks.rejected.match(tasksResult)) {
        console.warn('[bootstrap] fetchTasks failed:', tasksResult.error);
      }
    };

    bootstrap().finally(() => {
      if (!isCancelled) setIsReady(true);
    });

    return () => {
      isCancelled = true;
      setSessionExpiredListener(null);
    };
  }, [dispatch]);

  return { isReady };
}
