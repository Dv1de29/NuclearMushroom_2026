import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export const APPEARANCE_CHOICES = ['system', 'light', 'dark'] as const;

/** What the user picked in Settings. `system` follows the phone's light/dark mode. */
export type AppearanceChoice = (typeof APPEARANCE_CHOICES)[number];

/** User configuration that persists across launches. Add new preferences here. */
export interface SettingsState {
  appearance: AppearanceChoice;
}

const initialState: SettingsState = {
  appearance: 'system',
};

const settingsSlice = createSlice({
  name: 'settings',
  initialState,
  reducers: {
    setAppearance(state, action: PayloadAction<AppearanceChoice>) {
      state.appearance = action.payload;
    },
  },
  selectors: {
    selectAppearance: (state) => state.appearance,
  },
});

export const { setAppearance } = settingsSlice.actions;
export const { selectAppearance } = settingsSlice.selectors;
export const settingsReducer = settingsSlice.reducer;
