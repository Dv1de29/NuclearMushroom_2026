import { useEffect, useState } from 'react';

import { initializeEncryptedLocalDb } from '@/db/encryptedLocalDb';
import { setSessionExpiredListener } from '@/services/api/client';
import { useAppDispatch } from '@/store';
import { handleSessionExpiredThunk, hydrateAuthSession } from '@/store/auth/auth.thunks';
import { fetchTasks } from '@/store/tasks/tasks.thunks';
import { fetchTeams } from '@/store/teams/teams.thunks';
import { fetchUser } from '@/store/user/user.thunks';

/**
 * Runs the app's startup work once and reports when it's done:
 * 1. Initializes the SQLCipher-encrypted local DB and attaches `localAuditLogger`.
 * 2. Wires the API client's session-expired callback to reset Redux auth state.
 * 3. Rehydrates the session securely by verifying `expo-secure-store`.
 * 4. With a valid session, refreshes the profile, teams and tasks (in parallel).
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

      const isAuthenticated = await dispatch(hydrateAuthSession());
      if (!isAuthenticated) {
        return;
      }

      const [userResult, teamsResult, tasksResult] = await Promise.all([
        dispatch(fetchUser()),
        dispatch(fetchTeams()),
        dispatch(fetchTasks()),
      ]);
      // On failure the saved profile and tasks stay, so the app still opens offline.
      if (__DEV__ && fetchUser.rejected.match(userResult)) {
        console.warn('[bootstrap] fetchUser failed:', userResult.error);
      }
      if (__DEV__ && fetchTeams.rejected.match(teamsResult)) {
        console.warn('[bootstrap] fetchTeams failed:', teamsResult.error);
      }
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
