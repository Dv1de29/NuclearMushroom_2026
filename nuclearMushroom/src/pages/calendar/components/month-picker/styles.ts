import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.two,
  },
  triggerText: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '600',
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
    maxWidth: 400,
    alignSelf: 'center',
    borderRadius: 24,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  yearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  yearText: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
  },
  yearButton: {
    padding: Spacing.two,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: Spacing.two,
  },
  month: {
    width: '33.333%',
    alignItems: 'center',
  },
  monthPill: {
    minWidth: 72,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: 999,
  },
  monthText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
  },
  monthTextSelected: {
    fontWeight: '700',
  },
});
