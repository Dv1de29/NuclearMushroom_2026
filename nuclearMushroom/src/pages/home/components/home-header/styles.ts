import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const BELL_BUTTON_SIZE = 44;

export const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  greeting: {
    flexShrink: 1,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  bellButton: {
    width: BELL_BUTTON_SIZE,
    height: BELL_BUTTON_SIZE,
    borderRadius: BELL_BUTTON_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
