import { combineReducers, configureStore, type ThunkAction, type UnknownAction } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import {
  FLUSH,
  PAUSE,
  PERSIST,
  persistReducer,
  persistStore,
  PURGE,
  REGISTER,
  REHYDRATE,
} from 'redux-persist';

import { authReducer } from './auth/auth.slice';
import { notificationsReducer } from './notifications/notifications.slice';
import { settingsReducer } from './settings/settings.slice';
import { reduxPersistStorage } from './storage';
import { tasksReducer } from './tasks/tasks.slice';
import { teamsReducer } from './teams/teams.slice';
import { userReducer } from './user/user.slice';

const rootReducer = combineReducers({
  auth: authReducer,
  settings: settingsReducer,
  user: userReducer,
  tasks: tasksReducer,
  teams: teamsReducer,
  notifications: notificationsReducer,
});

const persistedReducer = persistReducer(
  {
    key: 'root',
    version: 1,
    storage: reduxPersistStorage,
    // Saved on the phone so they survive a restart.
    // SECURITY: `auth` is intentionally NOT whitelisted here; session tokens and
    // the decrypted X25519 private key live strictly in `expo-secure-store`.
    whitelist: ['settings', 'user'],
  },
  rootReducer,
);

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      // redux-persist dispatches actions carrying functions; that's expected.
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export const persistor = persistStore(store);

export type RootState = ReturnType<typeof rootReducer>;
export type AppDispatch = typeof store.dispatch;
export type AppThunk<ReturnType = void> = ThunkAction<
  ReturnType,
  RootState,
  unknown,
  UnknownAction
>;

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
