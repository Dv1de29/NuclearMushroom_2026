import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const LABEL_COLUMN_WIDTH = 140;

export const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  label: {
    width: LABEL_COLUMN_WIDTH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    // Lines the label up with the first line of the value.
    minHeight: 28,
  },
  labelText: {
    flexShrink: 1,
    fontSize: 16,
    lineHeight: 22,
  },
  value: {
    flex: 1,
    justifyContent: 'center',
    minHeight: 28,
    gap: Spacing.two,
  },
  valueText: {
    fontSize: 16,
    lineHeight: 22,
  },
});
