import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
  },
  count: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  list: {
    gap: Spacing.three,
  },
  empty: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    paddingVertical: Spacing.five,
  },
});
