import { useEffect, useState } from 'react';

import { initializeEncryptedLocalDb } from '@/db/encryptedLocalDb';
import { setSessionExpiredListener } from '@/services/api/client';
import { useAppDispatch } from '@/store';
import { handleSessionExpiredThunk, hydrateAuthSession } from '@/store/auth/auth.thunks';
import { fetchTasks } from '@/store/tasks/tasks.thunks';
import { fetchTeams } from '@/store/teams/teams.thunks';

/**
 * Runs the app's startup work once and reports when it's done:
 * 1. Initializes the SQLCipher-encrypted local DB and attaches `localAuditLogger`.
 * 2. Wires the API client's session-expired callback to reset Redux auth state.
 * 3. Rehydrates the session securely by verifying `expo-secure-store` & `GET /user/`.
 * 4. For activated standard users, refreshes teams and tasks in parallel.
 *    Admins and users pending first-login setup never fetch `/tasks/`.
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
      try {
        await initializeEncryptedLocalDb();
      } catch (error) {
        console.error('[bootstrap] Encrypted local DB init failed:', error);
      }

      const session = await dispatch(hydrateAuthSession());
      if (!session.isAuthenticated || session.mustChangePassword) {
        return;
      }

      if (session.role === 'user') {
        const [teamsResult, tasksResult] = await Promise.all([
          dispatch(fetchTeams()),
          dispatch(fetchTasks()),
        ]);
        // On failure the saved profile and tasks stay, so the app still opens offline.
        if (__DEV__ && fetchTeams.rejected.match(teamsResult)) {
          console.warn('[bootstrap] fetchTeams failed:', teamsResult.error);
        }
        if (__DEV__ && fetchTasks.rejected.match(tasksResult)) {
          console.warn('[bootstrap] fetchTasks failed:', tasksResult.error);
        }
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
