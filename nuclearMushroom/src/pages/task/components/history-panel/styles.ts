import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
  panel: {
    marginTop: Spacing.two,
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  counter: {
    alignSelf: 'flex-end',
    borderRadius: 6,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
  },
  counterText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
});
