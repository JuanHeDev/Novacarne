import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { styles } from './styles';

export default function ProgresoCanales({ capturados, esperados }: { capturados: number; esperados: number }) {
  const { colors } = useTheme();
  const pct = esperados > 0 ? Math.min(100, Math.round((capturados / esperados) * 100)) : 0;
  const completo = esperados > 0 && capturados >= esperados;
  return (
    <View style={styles.progresoContainer}>
      <View style={styles.progresoHeader}>
        <Text style={[styles.progresoLabel, { color: colors.text + '99' }]}>Canales capturados</Text>
        <Text style={[styles.progresoValor, { color: completo ? colors.success : colors.accent }]}>
          {capturados} / {esperados}
        </Text>
      </View>
      <View style={[styles.progresoBar, { backgroundColor: colors.accent + '22' }]}>
        <View style={[styles.progresoFill, { width: `${pct}%`, backgroundColor: completo ? colors.success : colors.accent }]} />
      </View>
      {completo && (
        <View style={styles.progresoCompletoRow}>
          <MaterialCommunityIcons name="check-circle" size={14} color="#4CAF50" />
          <Text style={[styles.progresoCompleto, { color: colors.success }]}>Lote completo</Text>
        </View>
      )}
    </View>
  );
}
