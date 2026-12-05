import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { LoteEntrada, formatNum } from './helpers';
import { styles } from './styles';

export default function EntradaCard({ entrada: e, onEditarCanales }: { entrada: LoteEntrada; onEditarCanales: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tarjeta, { backgroundColor: colors.card, borderColor: colors.accent + '55' }]}>
      <View style={styles.tarjetaHeader}>
        <View style={[styles.fechaBadge, { backgroundColor: colors.accent + '22' }]}>
          <Text style={[styles.fechaDia, { color: colors.accent }]}>{new Date(e.fecha_recepcion).getDate()}</Text>
          <Text style={[styles.fechaMes, { color: colors.accent }]}>
            {new Date(e.fecha_recepcion).toLocaleDateString('es-CO', { month: 'short' })}
          </Text>
        </View>
        <View style={styles.headerInfo}>
          <Text style={[styles.tarjetaTitulo, { color: colors.text }]} numberOfLines={1}>
            {new Date(e.fecha_recepcion).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
        <TouchableOpacity accessibilityLabel="Editar canales"
          style={[styles.canalesBtn, { backgroundColor: colors.accent + '22' }]}
          onPress={onEditarCanales}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons name="format-list-numbered" size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <View style={styles.metricasRow}>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="weight" size={18} color={colors.accent} />
          <Text style={[styles.metricaValor, { color: colors.text }]}>{formatNum(e.peso_total_lote)} kg</Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Peso lote</Text>
        </View>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="store" size={18} color={colors.accent} />
          <Text style={[styles.metricaValorSmall, { color: colors.text }]} numberOfLines={1}>
            {e.sucursales?.nombre || '—'}
          </Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Sucursal</Text>
        </View>
      </View>

      <View style={[styles.capturaRow, { borderTopColor: colors.accent + '22' }]}>
        <MaterialCommunityIcons name="account" size={16} color={colors.accent} />
        <Text style={[styles.capturaText, { color: colors.text + '99' }]} numberOfLines={1}>
          Capturado por: {e.capturado_por || '—'}
        </Text>
      </View>

      {e.notas ? (
        <View style={[styles.notasContainer, { borderTopColor: colors.accent + '22', backgroundColor: colors.accent + '0d' }]}>
          <MaterialCommunityIcons name="note-text-outline" size={16} color={colors.accent} />
          <Text style={[styles.notasText, { color: colors.text + 'bb' }]} numberOfLines={2}>
            {e.notas}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
