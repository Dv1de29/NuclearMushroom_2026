import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  input: {
    // Strip the input's own spacing and box, so it lines up exactly like plain text.
    padding: 0,
    margin: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    textAlignVertical: 'top',
  },
});
