import { useEffect, useState } from 'react';

import { useAppDispatch } from '@/store';
import { fetchUser } from '@/store/user/user.thunks';

/**
 * Runs the app's startup work once and reports when it's done.
 * Add new startup steps (config, feature flags…) to `bootstrap` below.
 *
 * A failed step doesn't block the app: it opens with whatever is saved.
 */
export function useAppBootstrap(): { isReady: boolean } {
  const dispatch = useAppDispatch();
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    const bootstrap = async () => {
      const userResult = await dispatch(fetchUser());
      if (fetchUser.rejected.match(userResult) && __DEV__) {
        console.warn('[bootstrap] fetchUser failed:', userResult.error);
      }
    };

    bootstrap().finally(() => {
      if (!isCancelled) setIsReady(true);
    });

    return () => {
      isCancelled = true;
    };
  }, [dispatch]);

  return { isReady };
}
