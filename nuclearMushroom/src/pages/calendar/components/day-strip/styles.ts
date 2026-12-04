import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const DAY_CIRCLE_SIZE = 44;
/** Fixed width of one day, so the list can jump to any day without measuring. */
export const DAY_ITEM_WIDTH = 56;

export const styles = StyleSheet.create({
  day: {
    width: DAY_ITEM_WIDTH,
    alignItems: 'center',
    gap: Spacing.two,
  },
  weekday: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  circle: {
    width: DAY_CIRCLE_SIZE,
    height: DAY_CIRCLE_SIZE,
    borderRadius: DAY_CIRCLE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '500',
  },
  dayNumberSelected: {
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
});
