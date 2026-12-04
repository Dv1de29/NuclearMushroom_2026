import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const AVATAR_SIZE = 32;
/** How much each avatar slides under the previous one. */
export const AVATAR_OVERLAP = 10;
export const AVATAR_BORDER = 2;

export const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  pressed: {
    opacity: 0.8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  priorityPill: {
    borderRadius: 999,
    paddingHorizontal: Spacing.two + Spacing.one,
    paddingVertical: Spacing.one,
  },
  priorityText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  progress: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  timeText: {
    fontSize: 15,
    lineHeight: 20,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  dueText: {
    flexShrink: 1,
    fontSize: 15,
    lineHeight: 20,
  },
  dueDate: {
    fontWeight: '600',
  },
  avatars: {
    flexDirection: 'row',
  },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: AVATAR_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    fontSize: 11,
    fontWeight: '700',
  },
});
