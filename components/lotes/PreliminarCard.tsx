import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import ProgresoCanales from './ProgresoCanales';
import { Preliminar, formatNum } from './helpers';
import { styles } from './styles';

export default function PreliminarCard({ preliminar: p, capturados, onPress }: { preliminar: Preliminar; capturados: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[styles.tarjeta, { backgroundColor: colors.card, borderColor: colors.accent + '55' }]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <View style={styles.tarjetaHeader}>
        <View style={[styles.fechaBadge, { backgroundColor: colors.accent + '22' }]}>
          <Text style={[styles.fechaDia, { color: colors.accent }]}>{new Date(p.fecha_compra).getDate()}</Text>
          <Text style={[styles.fechaMes, { color: colors.accent }]}>
            {new Date(p.fecha_compra).toLocaleDateString('es-CO', { month: 'short' })}
          </Text>
        </View>
        <View style={styles.headerInfo}>
          <Text style={[styles.tarjetaTitulo, { color: colors.text }]} numberOfLines={1}>
            Lote preliminar
          </Text>
          <Text style={[styles.headerSub, { color: colors.text + '99' }]}>
            {new Date(p.fecha_compra).toLocaleDateString('es-CO', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
          </Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={26} color={colors.accent} />
      </View>

      <View style={styles.metricasRow}>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="pig" size={18} color={colors.accent} />
          <Text style={[styles.metricaValor, { color: colors.text }]}>{p.cantidad_cerdo_en_pie.toLocaleString('en-US')}</Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Cerdos</Text>
        </View>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="weight" size={18} color={colors.accent} />
          <Text style={[styles.metricaValor, { color: colors.text }]}>{formatNum(p.peso_total_granja)} kg</Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Peso granja</Text>
        </View>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="cash" size={18} color={colors.accent} />
          <Text style={[styles.metricaValor, { color: colors.text }]}>${formatNum(p.costo_unitario)}</Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Costo/kg</Text>
        </View>
      </View>

      <ProgresoCanales capturados={capturados} esperados={p.cantidad_cerdo_en_pie * 2} />

      <View style={[styles.tarjetaFooter, { borderTopColor: colors.accent + '22' }]}>
        <Text style={[styles.footerText, { color: colors.text + '99' }]}>
          Peso prom. {formatNum(p.peso_promedio_pie)} kg
        </Text>
        <Text style={[styles.footerTotal, { color: colors.accent }]}>
          ${formatNum(p.costo_total_lote)}
        </Text>
      </View>
    </TouchableOpacity>
  );
}
