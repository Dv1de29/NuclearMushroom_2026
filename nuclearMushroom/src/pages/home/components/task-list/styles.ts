import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  title: {
    flexShrink: 1,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
  },
  seeAll: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
  },
  separator: {
    height: Spacing.three,
  },
  empty: {
    fontSize: 15,
    lineHeight: 20,
  },
});
