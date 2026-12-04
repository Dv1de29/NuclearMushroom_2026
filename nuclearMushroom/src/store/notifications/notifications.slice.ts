import { createEntityAdapter, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { clearAuthSession } from '@/store/auth/auth.slice';
import type { AppNotification } from '@/types/notification';

import { fetchNotifications } from './notifications.thunks';

/** The signed-in user's notifications, newest first. */
const notificationsAdapter = createEntityAdapter<AppNotification>({
  sortComparer: (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
});

export interface NotificationsState
  extends ReturnType<typeof notificationsAdapter.getInitialState> {
  /** Where the last `fetchNotifications` is. */
  loadStatus: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: NotificationsState = notificationsAdapter.getInitialState({
  loadStatus: 'idle',
  error: null,
});

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    /** One that just arrived over the live socket. */
    notificationReceived(state, action: PayloadAction<AppNotification>) {
      notificationsAdapter.upsertOne(state, action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      // Someone else's notifications must never show after signing out.
      .addCase(clearAuthSession, () => initialState)
      .addCase(fetchNotifications.pending, (state) => {
        state.loadStatus = 'loading';
      })
      .addCase(fetchNotifications.fulfilled, (state, action) => {
        state.loadStatus = 'succeeded';
        state.error = null;
        notificationsAdapter.setAll(state, action.payload);
      })
      .addCase(fetchNotifications.rejected, (state, action) => {
        state.loadStatus = 'failed';
        state.error = action.payload ?? 'Could not load your notifications.';
      });
  },
});

export const { notificationReceived } = notificationsSlice.actions;
export const notificationsReducer = notificationsSlice.reducer;

export const { selectAll: selectAllNotifications } = notificationsAdapter.getSelectors(
  (state: RootState) => state.notifications,
);
export const selectNotificationsLoadStatus = (state: RootState) => state.notifications.loadStatus;
export const selectNotificationsError = (state: RootState) => state.notifications.error;
