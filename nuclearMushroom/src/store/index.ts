import { combineReducers, configureStore } from '@reduxjs/toolkit';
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

import { settingsReducer } from './settings/settings.slice';
import { reduxPersistStorage } from './storage';
import { tasksReducer } from './tasks/tasks.slice';
import { userReducer } from './user/user.slice';

const rootReducer = combineReducers({
  settings: settingsReducer,
  user: userReducer,
  tasks: tasksReducer,
});

const persistedReducer = persistReducer(
  {
    key: 'root',
    version: 1,
    storage: reduxPersistStorage,
    // Saved on the phone so they survive a restart. Other server data (tasks) is refetched at startup.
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

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
