import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AppModal from '../ui/AppModal';
import PrimaryButton from '../ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { useTheme } from '../../contexts/ThemeContext';
import { fuentes } from '../../lib/tipografia';
import { LoteEntrada, PesoEditable, filtrarPeso, formatFechaHora } from './helpers';
import { modalStyles, styles } from './styles';

export default function EditarCanalesModal({ visible, entrada, pesos, editMode, cargando, onClose, onModificar, onCancelar, onGuardar, onCambiarPeso }: {
  visible: boolean;
  entrada: LoteEntrada | null;
  pesos: PesoEditable[];
  editMode: boolean;
  cargando: boolean;
  onClose: () => void;
  onModificar: () => void;
  onCancelar: () => void;
  onGuardar: () => void;
  onCambiarPeso: (numCanal: number, peso: string) => void;
}) {
  const { width, isMobile } = useBreakpoint();
  const { colors } = useTheme();
  return (
    <AppModal visible={visible} onRequestClose={onClose} width={isMobile ? width * 0.92 : 480} style={modalStyles.content}>
      <Text style={[modalStyles.title, { color: colors.text }]}>Canales del lote</Text>
      <Text style={[modalStyles.subtitle, { color: colors.text + '99' }]}>
        {entrada
          ? `${entrada.proveedor || 'Sin proveedor'} · ${entrada.fecha_recepcion ? formatFechaHora(entrada.fecha_recepcion) : ''}`
          : ''}
      </Text>

      {cargando ? (
        <ActivityIndicator size="large" color={colors.accent} style={{ marginVertical: 24 }} />
      ) : pesos.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginVertical: 24, fontSize: fuentes.small }}>
          Este lote no tiene captura de canales registrada.
        </Text>
      ) : (
        <>
          {!editMode && (
            <TouchableOpacity
              style={[styles.modificarBtn, { backgroundColor: colors.accent }]}
              onPress={onModificar}
              activeOpacity={0.7}
            >
              <MaterialCommunityIcons name="pencil" size={18} color="#fff" />
              <Text style={styles.modificarBtnText}>Modificar</Text>
            </TouchableOpacity>
          )}

          <ScrollView style={modalStyles.lista} contentContainerStyle={modalStyles.listaContent}>
            {pesos.map(p => (
              <View key={p.num_canal} style={[styles.canalRow, { borderColor: editMode ? colors.accent : colors.muted }]}>
                <Text style={[styles.canalLabel, { color: editMode ? colors.text : colors.muted }]}>Canal {p.num_canal}</Text>
                <View style={[styles.canalInputContainer, { borderColor: editMode ? colors.accent : '#bbb' }, !editMode && styles.canalInputReadonly]}>
                  <TextInput
                    style={[styles.canalInput, { color: editMode ? colors.text : colors.muted, pointerEvents: editMode ? 'auto' : 'none' }]}
                    value={p.peso}
                    onChangeText={text => editMode && onCambiarPeso(p.num_canal, filtrarPeso(text))}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={colors.muted}
                    textAlign="center"
                    editable={editMode}
                  />
                  <Text style={[styles.canalUnit, { color: editMode ? colors.text + '99' : colors.muted }]}>kg</Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </>
      )}

      <View style={modalStyles.buttons}>
        {editMode ? (
          <>
            <PrimaryButton variant="outline" label="Cancelar" onPress={onCancelar} style={{ flex: 1 }} />
            <PrimaryButton label="Guardar cambios" onPress={onGuardar} disabled={pesos.length === 0} style={{ flex: 1 }} />
          </>
        ) : (
          <PrimaryButton label="Cerrar" onPress={onClose} style={{ flex: 1 }} />
        )}
      </View>
    </AppModal>
  );
}
