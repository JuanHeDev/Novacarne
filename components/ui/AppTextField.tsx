import { StyleSheet, TextInput, TextInputProps } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { fuentes } from '../../lib/tipografia';

// Input de formularios con el borde de acento del tema. Acepta cualquier prop de TextInput.
export default function AppTextField({ style, ...props }: TextInputProps) {
  const { colors } = useTheme();
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      {...props}
      style={[styles.input, { borderColor: colors.accent, color: colors.text }, style]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    width: '100%',
    height: 46,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: fuentes.body,
  },
});
