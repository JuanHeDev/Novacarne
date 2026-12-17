import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { fuentes } from '../../lib/tipografia';
import CalendarioModal from './CalendarioModal';

type Props = {
  modo: 'dia' | 'rango';
  desde: string;
  hasta: string;
  onChange: (desde: string, hasta: string) => void;
};

// AAAA-MM-DD -> DD/MM/AAAA
const formato = (s: string) => (s ? s.split('-').reverse().join('/') : '');

// Campo con el estilo de AppTextField; al tocarlo abre el calendario.
export default function CampoFecha({ modo, desde, hasta, onChange }: Props) {
  const { colors } = useTheme();
  const [abierto, setAbierto] = useState(false);

  const texto =
    modo === 'dia'
      ? formato(desde) || 'Seleccionar día'
      : desde
        ? `${formato(desde)} – ${formato(hasta || desde)}`
        : 'Seleccionar intervalo';

  return (
    <>
      <TouchableOpacity
        style={[styles.campo, { borderColor: colors.accent }]}
        onPress={() => setAbierto(true)}
        activeOpacity={0.7}
      >
        <Text style={{ color: desde ? colors.text : colors.muted, fontSize: fuentes.body, flex: 1 }} numberOfLines={1}>
          {texto}
        </Text>
        <MaterialCommunityIcons name="calendar-month-outline" size={20} color={colors.accent} />
      </TouchableOpacity>

      <CalendarioModal
        visible={abierto}
        modo={modo}
        desde={desde}
        hasta={hasta}
        onConfirm={onChange}
        onClose={() => setAbierto(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  campo: {
    height: 46,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
