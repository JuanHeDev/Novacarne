import { Redirect, Slot } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useEsTelefono } from '../../lib/dispositivo';

/**
 * Caja (turnos, punto de venta) no está disponible en teléfonos, sin importar el rol ni la orientación.
 * Tablet y web sí tienen acceso.
 */
export default function CajaLayout() {
  const { colors } = useTheme();
  const telefono = useEsTelefono();
  if (telefono === null) {
    return <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}><ActivityIndicator color={colors.accent} /></View>;
  }
  if (telefono) return <Redirect href="/" />;
  return <Slot />;
}
