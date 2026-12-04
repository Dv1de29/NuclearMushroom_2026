import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

/** Space between the tag and the menu under it. */
export const MENU_OFFSET = 6;
export const MENU_WIDTH = 200;
/** Close to the menu's real height; used to open it above the tag when there's no room below. */
export const MENU_HEIGHT_ESTIMATE = 4 * 40 + 2 * Spacing.two;

export const styles = StyleSheet.create({
  trigger: {
    alignSelf: 'flex-start',
  },
  pressed: {
    opacity: 0.7,
  },
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
    // Lifts the menu off the page.
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  option: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
  },
});
