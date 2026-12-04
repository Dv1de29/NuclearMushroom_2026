import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect } from 'react';
import {
  ActivityIndicator,
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useColors } from '@/hooks/use-colors';

import {
  ELEVATED_BUTTON_FACE_HEIGHT,
  type ElevatedButtonVariant,
  getIconOnlySizeStyle,
  getRestHeight,
  getVariantColors,
  ICON_ONLY_SIZE,
  LABEL_TEXT,
  LOADER_SIZE,
  PRESS_3D,
  styles,
} from './styles';
import { PRESS_TIMING_IN, PRESS_TIMING_OUT, useElevatedButtonPress } from './useElevatedButtonPress';

export interface ElevatedButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  /** The label. A string or number gets the CTA text style; any other element renders as-is. Omit for an icon-only button. */
  children?: ReactNode;
  /**
   * Icon on the left of the label. On its own, the button becomes a circle.
   * Pass a function to receive the variant's content color: `(color) => <Plus color={color} />`.
   */
  icon?: ReactNode | ((color: string) => ReactNode);
  /**
   * - `primary`: the main action (default)
   * - `secondary`: a second, less important action
   * - `accent`: the app's accent color, for highlighted actions
   * - `positive`: confirms something good (green)
   * - `destructive`: deletes something or can't be undone
   * - `flat`: low emphasis, white with an outline
   */
  variant?: ElevatedButtonVariant;
  /** Stretch to the parent's width instead of hugging the label. */
  isFullWidth?: boolean;
  /** Shows a spinner and ignores presses. */
  isLoading?: boolean;
  /** Dims the button and ignores presses. */
  disabled?: boolean;
  /** Height of the visible face, lip excluded. Default 56. */
  faceHeight?: number;
  /** Diameter of an icon-only button. Default 56. */
  iconOnlySize?: number;
  /** Extra style for the pill (padding, margins). */
  containerStyle?: StyleProp<ViewStyle>;
  /** Extra style for the label. */
  textStyle?: StyleProp<TextStyle>;
}

/**
 * Pill button with a solid "lip" underneath that it presses into.
 * Modeled on monk-ui's ElevatedButton from smartheads/mobile-apps.
 *
 * @example
 * <ElevatedButton onPress={save}>Save</ElevatedButton>
 * <ElevatedButton variant="flat" isFullWidth>Maybe later</ElevatedButton>
 * <ElevatedButton
 *   icon={(color) => <Plus color={color} />}
 *   onPress={add}
 *   accessibilityLabel="Add"
 * />
 */
export function ElevatedButton({
  children,
  icon,
  variant = 'primary',
  isFullWidth = false,
  isLoading = false,
  disabled = false,
  faceHeight = ELEVATED_BUTTON_FACE_HEIGHT,
  iconOnlySize = ICON_ONLY_SIZE,
  containerStyle,
  textStyle,
  onPress,
  onPressIn,
  onPressOut,
  ...pressableProps
}: ElevatedButtonProps) {
  const colors = useColors();
  const { face, lip, content, outline } = getVariantColors(colors, variant);

  const isIconOnly = Boolean(icon) && children == null;
  const isInactive = disabled || isLoading;

  const isPressed = useSharedValue(0);
  // A press whose onPress unmounts the button cuts the release animation short.
  useEffect(() => () => cancelAnimation(isPressed), [isPressed]);

  const { containerPressStyle, pressStyle } = useElevatedButtonPress(isPressed, {
    disabled: isInactive,
    restBorderWidth: outline,
    restHeight: isIconOnly ? iconOnlySize + PRESS_3D.bottomBorderRest : getRestHeight(faceHeight),
    isFixedSize: isIconOnly,
  });

  const handlePressIn = (event: GestureResponderEvent) => {
    isPressed.set(withTiming(1, PRESS_TIMING_IN));
    if (onPress) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
    onPressIn?.(event);
  };
  const handlePressOut = (event: GestureResponderEvent) => {
    isPressed.set(withTiming(0, PRESS_TIMING_OUT));
    if (onPress) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
    onPressOut?.(event);
  };

  // The spinner slides in from behind the label (or crossfades over the icon).
  const loading = useSharedValue(isLoading ? 1 : 0);
  useEffect(() => {
    loading.set(withTiming(isLoading ? 1 : 0, { duration: 250 }));
  }, [isLoading, loading]);
  const loaderSlideStyle = useAnimatedStyle(() => ({
    opacity: loading.value,
    width: loading.value * LOADER_SIZE,
    marginLeft: loading.value * 8,
  }));
  const iconFadeStyle = useAnimatedStyle(() => ({ opacity: 1 - loading.value }));
  const loaderFadeStyle = useAnimatedStyle(() => ({ opacity: loading.value }));

  const tintedIcon = typeof icon === 'function' ? icon(content) : icon;

  const flatContainer = StyleSheet.flatten(containerStyle) ?? {};
  const outerRadius =
    typeof flatContainer.borderRadius === 'number'
      ? flatContainer.borderRadius
      : isIconOnly
        ? iconOnlySize / 2
        : 999;

  const spinner = <ActivityIndicator size="small" color={content} />;

  return (
    <Animated.View style={[pressStyle, isFullWidth && !isIconOnly ? styles.outerFullWidth : styles.outer]}>
      <Pressable
        role="button"
        accessibilityState={{ disabled: isInactive, busy: isLoading }}
        {...pressableProps}
        disabled={isInactive}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={styles.pressable}>
        <Animated.View
          style={[
            styles.container,
            isIconOnly && [styles.iconOnly, getIconOnlySizeStyle(iconOnlySize)],
            // The container is painted in the lip color and the face is an inset
            // layer on top: painting the face on the container itself bleeds ~1px
            // past the lip on rounded corners.
            { backgroundColor: lip, borderColor: lip, borderWidth: outline },
            containerStyle,
            containerPressStyle,
            disabled && styles.disabled,
          ]}>
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: face, borderRadius: Math.max(0, outerRadius - outline) },
            ]}
          />

          {isIconOnly ? (
            <View>
              <Animated.View style={iconFadeStyle}>{tintedIcon}</Animated.View>
              <Animated.View style={[styles.iconOnlyLoader, loaderFadeStyle]}>{spinner}</Animated.View>
            </View>
          ) : (
            <>
              {tintedIcon && <View style={styles.iconGap}>{tintedIcon}</View>}
              {typeof children === 'string' || typeof children === 'number' ? (
                <Text style={[LABEL_TEXT, { color: content }, textStyle]}>{children}</Text>
              ) : (
                children
              )}
              <Animated.View style={[styles.loaderContainer, loaderSlideStyle]}>{spinner}</Animated.View>
            </>
          )}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
