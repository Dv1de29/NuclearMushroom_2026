import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

import type { SemanticColors } from '@/theme/colors';

/** The visible face, lip excluded. Every text button's face is this tall. */
export const ELEVATED_BUTTON_FACE_HEIGHT = 56;

/** Diameter of an icon-only button's face. */
export const ICON_ONLY_SIZE = ELEVATED_BUTTON_FACE_HEIGHT;

export const LOADER_SIZE = 24;

/**
 * Geometry of the "3D" lip: a solid bottom border that collapses on press.
 * Same values as monk-ui's ElevatedButton.
 */
export const PRESS_3D = {
  /** Side/top outline of the filled variants. Zero: they have only the bottom lip. */
  borderWidth: 0,
  /** Side/top outline of the `flat` variant. */
  borderWidthThick: 2,
  /** Resting lip height. */
  bottomBorderRest: 4,
  /** Shallower static lip while disabled. */
  disabledBottomBorder: 2,
} as const;

export type ElevatedButtonVariant =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'positive'
  | 'destructive'
  | 'flat';

interface VariantColors {
  /** Face color. */
  face: string;
  /** Lip color, also the outline color for `flat`. */
  lip: string;
  /** Label, icon and spinner color. */
  content: string;
  /** Side/top outline width; also the lip's pressed width. */
  outline: number;
}

/**
 * Colors per variant. Labels on filled pills are white in both modes, because
 * the pill colors don't flip with light/dark either (as in monk-ui).
 */
export const getVariantColors = (
  colors: SemanticColors,
  variant: ElevatedButtonVariant,
): VariantColors => {
  switch (variant) {
    case 'secondary':
      return { face: colors.cta.secondary, lip: colors.shadow.dark, content: '#FFFFFF', outline: PRESS_3D.borderWidth };
    case 'accent':
      return { face: colors.accent.solid, lip: colors.shadow.dark, content: colors.accent.onSolid, outline: PRESS_3D.borderWidth };
    case 'positive':
      return { face: colors.positive.solid, lip: colors.shadow.dark, content: colors.positive.onSolid, outline: PRESS_3D.borderWidth };
    case 'destructive':
      return { face: colors.destructive.text, lip: colors.shadow.dark, content: '#FFFFFF', outline: PRESS_3D.borderWidth };
    case 'flat':
      // Low-emphasis pill: white face with a CTA-colored outline and label.
      return { face: '#FFFFFF', lip: colors.cta.primary, content: colors.cta.primary, outline: PRESS_3D.borderWidthThick };
    case 'primary':
    default:
      return { face: colors.cta.primary, lip: colors.shadow.dark, content: '#FFFFFF', outline: PRESS_3D.borderWidth };
  }
};

/** Same size and weight as monk-ui's default `cta/18-extrabold`, in the system font. */
export const LABEL_TEXT: TextStyle = {
  fontSize: 18,
  lineHeight: 28,
  fontWeight: '800',
  textAlign: 'center',
};

export const styles = StyleSheet.create({
  // Wrapper that moves down on press. Hugs its content unless full width.
  outer: { alignSelf: 'flex-start' },
  outerFullWidth: { alignSelf: 'stretch' },
  pressable: { alignSelf: 'stretch' },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  iconOnly: {
    paddingHorizontal: 0,
  },
  iconGap: {
    marginRight: 8,
  },
  disabled: {
    opacity: 0.5,
  },
  loaderContainer: {
    maxWidth: LOADER_SIZE,
    maxHeight: LOADER_SIZE,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconOnlyLoader: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

/** A text button's resting height: face plus lip. */
export const getRestHeight = (faceHeight: number) => faceHeight + PRESS_3D.bottomBorderRest;

export const getIconOnlySizeStyle = (size: number): ViewStyle => ({
  width: size,
  height: size + PRESS_3D.bottomBorderRest,
  borderRadius: size / 2,
});
