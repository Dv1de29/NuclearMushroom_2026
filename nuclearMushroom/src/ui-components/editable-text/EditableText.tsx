import { useEffect, useRef, useState } from 'react';
import { type StyleProp, TextInput, type TextStyle } from 'react-native';

import { useColors } from '@/hooks/use-colors';

import { styles } from './styles';

interface EditableTextProps {
  /** The saved text. */
  value: string;
  /** Called with the new text when editing stops and something changed. */
  onSave: (text: string) => void;
  /** Called on every keystroke, for a form that needs the text before editing stops. */
  onChangeText?: (text: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  /** Typography of the text it stands in for (size, line height, weight). */
  style?: StyleProp<TextStyle>;
  /**
   * One paragraph, like a title: Enter finishes editing instead of adding a line, and
   * pasted line breaks become spaces. Long text still wraps.
   */
  isSingleParagraph?: boolean;
  /** Can't be emptied: clearing it and leaving puts the saved text back. */
  isRequired?: boolean;
}

/**
 * Text that's editable in place: a text input with no border or background, styled like
 * the page's text, so tapping it feels like editing the page.
 *
 * Saves when the input loses focus, and when the page closes mid-edit.
 */
export function EditableText({
  value,
  onSave,
  onChangeText,
  placeholder,
  accessibilityLabel,
  style,
  isSingleParagraph = false,
  isRequired = false,
}: EditableTextProps) {
  const colors = useColors();
  const [draft, setDraft] = useState(value);

  /** What leaving the input should save, or `null` for nothing. */
  const toSave = (text: string, saved: string) => {
    const final = isSingleParagraph ? text.trim() : text;
    if (isRequired && final.trim() === '') return null;
    return final !== saved ? final : null;
  };

  const finishEditing = () => {
    const text = toSave(draft, value);
    if (text !== null) onSave(text);
    // Shows what was kept: the trimmed text, or the saved one if it can't be empty.
    setDraft(text ?? value);
  };

  // Closing the modal with the keyboard up unmounts the input without blurring it;
  // keep the latest text and save it on the way out.
  const latest = useRef({ draft, value, onSave, toSave });
  useEffect(() => {
    latest.current = { draft, value, onSave, toSave };
  });
  useEffect(
    () => () => {
      const { draft: lastDraft, value: lastValue, onSave: lastSave, toSave: check } =
        latest.current;
      const text = check(lastDraft, lastValue);
      if (text !== null) lastSave(text);
    },
    [],
  );

  return (
    <TextInput
      value={draft}
      onChangeText={(text) => {
        const next = isSingleParagraph ? text.replace(/\n/g, ' ') : text;
        setDraft(next);
        onChangeText?.(next);
      }}
      onBlur={finishEditing}
      multiline
      // Enter leaves the input in a single paragraph; otherwise it's a new line.
      submitBehavior={isSingleParagraph ? 'blurAndSubmit' : 'newline'}
      returnKeyType={isSingleParagraph ? 'done' : 'default'}
      // Grows with its text; the page's ScrollView does the scrolling.
      scrollEnabled={false}
      placeholder={placeholder}
      placeholderTextColor={colors.text.tertiary}
      accessibilityLabel={accessibilityLabel}
      selectionColor={colors.accent.solid}
      underlineColorAndroid="transparent"
      style={[styles.input, { color: colors.text.primary }, style]}
    />
  );
}
