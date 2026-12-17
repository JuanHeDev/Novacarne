import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../contexts/ThemeContext';
import { fuentes } from '../../lib/tipografia';
import AppModal from './AppModal';
import PrimaryButton from './PrimaryButton';

type Props = {
  visible: boolean;
  modo: 'dia' | 'rango';
  desde: string; // AAAA-MM-DD o ''
  hasta: string; // AAAA-MM-DD o ''
  onConfirm: (desde: string, hasta: string) => void;
  onClose: () => void;
};

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D']; // semana empieza en lunes

// Calendario mensual. Modo "dia": un toque elige el día. Modo "rango": el primer toque es inicio y el segundo, fin.
export default function CalendarioModal({ visible, modo, desde, hasta, onConfirm, onClose }: Props) {
  const { colors } = useTheme();
  const base = desde ? new Date(desde + 'T00:00:00') : new Date();
  const [mes, setMes] = useState(new Date(base.getFullYear(), base.getMonth(), 1));
  const [inicio, setInicio] = useState(desde);
  const [fin, setFin] = useState(modo === 'rango' ? hasta : '');

  // Al abrir, arranca con la selección actual
  useEffect(() => {
    if (!visible) return;
    const b = desde ? new Date(desde + 'T00:00:00') : new Date();
    setMes(new Date(b.getFullYear(), b.getMonth(), 1));
    setInicio(desde);
    setFin(modo === 'rango' ? hasta : '');
  }, [visible]);

  const celdas = useMemo(() => {
    const y = mes.getFullYear();
    const m = mes.getMonth();
    const primerDia = (new Date(y, m, 1).getDay() + 6) % 7; // 0 = lunes
    const diasMes = new Date(y, m + 1, 0).getDate();
    const arr: (string | null)[] = Array(primerDia).fill(null);
    for (let d = 1; d <= diasMes; d++) arr.push(iso(y, m, d));
    while (arr.length % 7 !== 0) arr.push(null);
    return arr;
  }, [mes]);

  const tocar = (dia: string) => {
    if (modo === 'dia') {
      setInicio(dia);
      setFin(dia);
      return;
    }
    if (!inicio || fin) {
      setInicio(dia);
      setFin('');
    } else if (dia < inicio) {
      setFin(inicio);
      setInicio(dia);
    } else {
      setFin(dia);
    }
  };

  const enRango = (dia: string) => {
    if (modo !== 'rango' || !inicio) return false;
    const f = fin || inicio;
    return dia >= inicio && dia <= f;
  };

  const confirmar = () => {
    if (!inicio) return;
    onConfirm(inicio, modo === 'dia' ? inicio : fin || inicio);
    onClose();
  };

  const tituloMes = mes.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  const hoy = iso(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

  return (
    <AppModal visible={visible} onRequestClose={onClose} width={340}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => setMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1))} hitSlop={8}>
          <MaterialCommunityIcons name="chevron-left" size={26} color={colors.accent} />
        </TouchableOpacity>
        <Text style={[styles.titulo, { color: colors.text }]}>{tituloMes}</Text>
        <TouchableOpacity onPress={() => setMes(new Date(mes.getFullYear(), mes.getMonth() + 1, 1))} hitSlop={8}>
          <MaterialCommunityIcons name="chevron-right" size={26} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <View style={styles.fila}>
        {DIAS.map(d => (
          <Text key={d} style={[styles.diaSemana, { color: colors.muted }]}>{d}</Text>
        ))}
      </View>

      <View style={styles.grid}>
        {celdas.map((dia, i) => {
          if (!dia) return <View key={i} style={styles.celda} />;
          const esExtremo = dia === inicio || dia === fin;
          const rango = enRango(dia) && !esExtremo;
          const numero = Number(dia.slice(8));
          return (
            <TouchableOpacity
              key={dia}
              style={[
                styles.celda,
                rango && { backgroundColor: colors.accent + '22' },
                esExtremo && { backgroundColor: colors.accent, borderRadius: 999 },
              ]}
              onPress={() => tocar(dia)}
            >
              <Text
                style={{
                  color: esExtremo ? colors.onAccent : colors.text,
                  fontWeight: dia === hoy ? '700' : '400',
                  fontSize: fuentes.small,
                }}
              >
                {numero}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={{ color: colors.muted, fontSize: fuentes.caption, textAlign: 'center' }}>
        {modo === 'dia'
          ? 'Toca un día para elegirlo'
          : !inicio
            ? 'Toca el día de inicio'
            : !fin
              ? 'Ahora toca el día final (o confirma un solo día)'
              : `${inicio} → ${fin}`}
      </Text>

      <View style={styles.acciones}>
        <PrimaryButton label="Cancelar" variant="outline" onPress={onClose} style={{ flex: 1 }} />
        <PrimaryButton label="Aceptar" onPress={confirmar} disabled={!inicio} style={{ flex: 1 }} />
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { fontSize: fuentes.heading, fontWeight: '600', textTransform: 'capitalize' },
  fila: { flexDirection: 'row' },
  diaSemana: { flex: 1, textAlign: 'center', fontSize: fuentes.caption },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  celda: { width: `${100 / 7}%`, height: 40, alignItems: 'center', justifyContent: 'center' },
  acciones: { flexDirection: 'row', gap: 10, marginTop: 6 },
});
