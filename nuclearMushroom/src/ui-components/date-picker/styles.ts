import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const DAY_CELL_SIZE = 40;

export const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + Spacing.one,
  },
  triggerText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
  },
  // Lines up with the other values of a task property row.
  inlineTrigger: {
    minHeight: 28,
    justifyContent: 'center',
  },
  inlineText: {
    fontSize: 16,
    lineHeight: 22,
  },
  pressed: {
    opacity: 0.7,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: Spacing.four,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  panel: {
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    borderRadius: 24,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.one,
  },
  monthText: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  navButton: {
    padding: Spacing.two,
  },
  navButtonDisabled: {
    opacity: 0.3,
  },
  week: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  weekdayCell: {
    width: DAY_CELL_SIZE,
    alignItems: 'center',
  },
  weekdayText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  dayCell: {
    width: DAY_CELL_SIZE,
    height: DAY_CELL_SIZE,
    borderRadius: DAY_CELL_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayText: {
    fontSize: 16,
    lineHeight: 22,
  },
  dayTextSelected: {
    fontWeight: '700',
  },
  dayDisabled: {
    opacity: 0.3,
  },
});
