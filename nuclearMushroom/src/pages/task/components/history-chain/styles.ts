import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const AVATAR_SIZE = 40;
export const RING_WIDTH = 2;
/** Space between the ring and the photo. */
const RING_GAP = 2;
const RING_SIZE = AVATAR_SIZE + 2 * (RING_WIDTH + RING_GAP);
const NAME_LINE_HEIGHT = 18;
const CAPTION_LINE_HEIGHT = 16;
const NAME_MARGIN = Spacing.one;

/** One person, ring to caption. */
export const NODE_WIDTH = 88;
export const NODE_HEIGHT = RING_SIZE + NAME_MARGIN + NAME_LINE_HEIGHT + CAPTION_LINE_HEIGHT;
/** Center of one column to the next. */
export const COLUMN_PITCH = NODE_WIDTH + Spacing.three;
/** Top of one row to the next; the gap below a node holds the arrows. */
export const ROW_HEIGHT = NODE_HEIGHT + 44;
/** Where an arrow leaves a node, just under its caption. */
export const EDGE_START = NODE_HEIGHT + Spacing.one;

export const styles = StyleSheet.create({
  plotScroll: {
    // Centers a narrow tree; a wide one scrolls sideways.
    flexGrow: 1,
    justifyContent: 'center',
  },
  edges: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  node: {
    position: 'absolute',
    width: NODE_WIDTH,
    alignItems: 'center',
  },
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    marginTop: NAME_MARGIN,
    fontSize: 14,
    lineHeight: NAME_LINE_HEIGHT,
    fontWeight: '600',
    maxWidth: NODE_WIDTH,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.half,
    maxWidth: NODE_WIDTH,
  },
  caption: {
    fontSize: 12,
    lineHeight: CAPTION_LINE_HEIGHT,
  },
  timeline: {
    marginTop: Spacing.three,
    gap: Spacing.two,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  timelineText: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  timelineTime: {
    marginLeft: 'auto',
    paddingLeft: Spacing.two,
    fontSize: 12,
    lineHeight: 16,
  },
  empty: {
    marginTop: Spacing.two,
    fontSize: 14,
    lineHeight: 20,
  },
});
