import {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';

import { PRESS_3D } from './styles';

/** Snappy press in, slightly slower release. Same timings as monk-ui. */
export const PRESS_TIMING_IN = { duration: 60, easing: Easing.out(Easing.quad) } as const;
export const PRESS_TIMING_OUT = { duration: 120, easing: Easing.out(Easing.quad) } as const;

interface PressConfig {
  disabled: boolean;
  /** The variant's side/top outline width; the lip collapses down to it. */
  restBorderWidth: number;
  /** Resting box height, lip included. */
  restHeight: number;
  /** Icon-only buttons have a fixed height instead of a minimum one. */
  isFixedSize: boolean;
}

/**
 * The "3D press": the bottom lip collapses while the button moves down by the
 * same amount, so its bottom edge stays put and only the top edge drops.
 * `marginBottom` gives back the space the box loses, so nothing around it moves.
 * No shadows, so it looks the same on iOS and Android.
 *
 * @param isPressed - 0 at rest, 1 fully pressed.
 */
export function useElevatedButtonPress(
  isPressed: SharedValue<number>,
  { disabled, restBorderWidth, restHeight, isFixedSize }: PressConfig,
) {
  const travel = PRESS_3D.bottomBorderRest - restBorderWidth;

  const containerPressStyle = useAnimatedStyle(() => {
    if (disabled) {
      const height = restHeight;
      return isFixedSize
        ? { borderBottomWidth: PRESS_3D.disabledBottomBorder, height, minHeight: height }
        : { borderBottomWidth: PRESS_3D.disabledBottomBorder, minHeight: height };
    }

    const borderBottomWidth = interpolate(
      isPressed.value,
      [0, 1],
      [PRESS_3D.bottomBorderRest, restBorderWidth],
    );
    // The box shrinks by exactly what the lip loses, so the face keeps its size.
    const height = interpolate(isPressed.value, [0, 1], [restHeight, restHeight - travel]);

    return isFixedSize
      ? { borderBottomWidth, height, minHeight: height }
      : { borderBottomWidth, minHeight: height };
  });

  const pressStyle = useAnimatedStyle(() => {
    const offset = disabled ? 0 : interpolate(isPressed.value, [0, 1], [0, travel]);
    return { transform: [{ translateY: offset }], marginBottom: offset };
  });

  return { containerPressStyle, pressStyle };
}
