import { StyleProp, StyleSheet, Text, TouchableOpacity, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { fuentes } from '../../lib/tipografia';

type PrimaryButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'solid' | 'outline' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

// "solid" = acción principal (acento; gris si está deshabilitado). "outline" = secundaria. "danger" = acciones destructivas.
export default function PrimaryButton({ label, onPress, variant = 'solid', disabled, style }: PrimaryButtonProps) {
  const { colors } = useTheme();
  const isOutline = variant === 'outline';
  const base = variant === 'danger' ? colors.danger : colors.accent;

  const containerColor = isOutline
    ? { borderColor: colors.accent, borderWidth: 2 }
    : { backgroundColor: disabled ? colors.muted : base };
  const textColor = isOutline ? colors.accent : colors.onAccent;

  return (
    <TouchableOpacity style={[styles.button, containerColor, style]} onPress={onPress} disabled={disabled}>
      <Text style={[styles.text, { color: textColor }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
});
