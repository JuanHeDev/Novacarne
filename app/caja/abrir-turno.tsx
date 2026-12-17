import AlertModal from '../../components/AlertModal';
import Header from '../../components/Header';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { useTipografia } from '../../hooks/useTipografia';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { getPerfil } from '../../lib/perfil';
import { supabase } from '../../lib/supabase';

const mensajeSinAutorizar = 'Este dispositivo no está autorizado para caja. Pide al administrador que lo registre en Consultas > Dispositivos.';
const esSinAutorizar = (m: string) => /row-level security|no está autorizado/i.test(m);

type TurnoAbierto = { id: string; fecha_apertura: string };
type TurnoGlobal = {
  id: string;
  fecha_apertura: string;
  sucursales: { nombre: string } | null;
  perfiles: { nombre_completo: string } | null;
};

export default function AbrirTurno() {
  const router = useRouter();
  const { isDark, colors } = useTheme();
  const { isWeb, isTablet } = useBreakpoint();
  const tipo = useTipografia();

  const [cargando, setCargando] = useState(true);
  const [esAdmin, setEsAdmin] = useState(false);
  const [turnosGlobal, setTurnosGlobal] = useState<TurnoGlobal[]>([]);
  const [sucursalId, setSucursalId] = useState<string | null>(null);
  const [usuarioId, setUsuarioId] = useState<string | null>(null);
  const [turnoAbierto, setTurnoAbierto] = useState<TurnoAbierto | null>(null);
  const [fondo, setFondo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [alerta, setAlerta] = useState<{ titulo: string; mensaje: string; tipo: 'success' | 'error' } | null>(null);

  useEffect(() => {
    let activo = true;
    (async () => {
      const [perfil, { data: sesion }] = await Promise.all([getPerfil(), supabase.auth.getSession()]);
      if (!activo) return;
      const uid = sesion.session?.user.id ?? null;
      const sucursal = perfil?.sucursal_id ?? null;
      setUsuarioId(uid);
      setSucursalId(sucursal);
      const admin = perfil?.rol === 'administrador';
      setEsAdmin(admin);
      if (admin) {
        // El admin ve los turnos abiertos de todas las sucursales (RLS: turnos_select)
        const { data } = await supabase
          .from('turnos')
          .select('id, fecha_apertura, sucursales(nombre), perfiles(nombre_completo)')
          .eq('estado', 'abierto')
          .order('fecha_apertura', { ascending: false });
        if (activo) setTurnosGlobal((data as unknown as TurnoGlobal[]) ?? []);
      } else if (sucursal) {
        const { data } = await supabase
          .from('turnos')
          .select('id, fecha_apertura')
          .eq('sucursal_id', sucursal)
          .eq('estado', 'abierto')
          .order('fecha_apertura', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (activo) setTurnoAbierto(data ?? null);
      }
      if (activo) setCargando(false);
    })();
    return () => { activo = false; };
  }, []);

  async function abrirTurno() {
    const monto = parseFloat(fondo.replace(',', '.'));
    if (isNaN(monto) || monto < 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlerta({ titulo: 'Error', mensaje: 'Ingresa un fondo fijo válido.', tipo: 'error' });
      return;
    }
    if (!sucursalId || !usuarioId) {
      setAlerta({ titulo: 'Error', mensaje: 'Tu usuario no tiene sucursal asignada.', tipo: 'error' });
      return;
    }

    setGuardando(true);
    const { data, error } = await supabase
      .from('turnos')
      .insert({ sucursal_id: sucursalId, usuario_id: usuarioId, fondo_fijo_inicial: monto, estado: 'abierto' })
      .select('id, fecha_apertura')
      .single();
    setGuardando(false);

    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      const yaAbierto = error.code === '23505';
      setAlerta({
        titulo: yaAbierto ? 'Turno ya abierto' : 'No se pudo abrir el turno',
        mensaje: yaAbierto ? 'Esta sucursal ya tiene un turno abierto.' : esSinAutorizar(error.message) ? mensajeSinAutorizar : error.message,
        tipo: 'error',
      });
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTurnoAbierto(data);
    setFondo('');
    setAlerta({ titulo: 'Turno abierto', mensaje: 'El turno se abrió correctamente.', tipo: 'success' });
  }

  const cardWidth = isWeb ? 560 : isTablet ? 480 : undefined;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header />

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, width: cardWidth ?? '92%' }]}>
          <View style={[styles.iconCircle, { backgroundColor: colors.accent + '22' }]}>
            <MaterialCommunityIcons name="cash-register" size={36} color={colors.accent} />
          </View>
          <Text style={[styles.titulo, { color: colors.text, fontSize: tipo.display }]}>Caja</Text>

          {cargando ? (
            <Text style={[styles.info, { color: colors.muted }]}>Cargando…</Text>
          ) : esAdmin ? (
            <>
              <Text style={[styles.info, { color: colors.muted }]}>
                El administrador no opera la caja. El turno lo abre el cajero con su propio perfil.
              </Text>
              <Text style={[styles.label, { color: colors.text }]}>Turnos abiertos por sucursal</Text>
              {turnosGlobal.length === 0 ? (
                <Text style={[styles.info, { color: colors.muted }]}>No hay turnos abiertos.</Text>
              ) : (
                turnosGlobal.map(t => (
                  <View key={t.id} style={[styles.turnoFila, { borderColor: colors.border }]}>
                    <Text style={[styles.turnoSucursal, { color: colors.text }]}>{t.sucursales?.nombre ?? 'Sin sucursal'}</Text>
                    <Text style={[styles.info, { color: colors.muted }]}>
                      {t.perfiles?.nombre_completo ?? 'Sin cajero'} · desde {new Date(t.fecha_apertura).toLocaleString('es-MX')}
                    </Text>
                  </View>
                ))
              )}
              <PrimaryButton label="Volver" variant="outline" onPress={() => router.back()} />
            </>
          ) : turnoAbierto ? (
            <>
              <View style={[styles.estado, { backgroundColor: colors.success + '22' }]}>
                <MaterialCommunityIcons name="check-circle" size={20} color={colors.success} />
                <Text style={[styles.estadoTexto, { color: colors.success }]}>Turno abierto</Text>
              </View>
              <Text style={[styles.info, { color: colors.muted }]}>
                Desde {new Date(turnoAbierto.fecha_apertura).toLocaleString('es-MX')}
              </Text>
              <PrimaryButton label="Ir al punto de venta" onPress={() => router.push('/caja/punto-venta')} />
              <PrimaryButton label="Volver" variant="outline" onPress={() => router.back()} />
            </>
          ) : (
            <>
              <Text style={[styles.info, { color: colors.muted }]}>
                No hay un turno abierto en tu sucursal. Abre uno para registrar entradas y despieces.
              </Text>
              <Text style={[styles.label, { color: colors.text }]}>Fondo fijo inicial</Text>
              <TextInput
                value={fondo}
                onChangeText={setFondo}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
              />
              <PrimaryButton
                label={guardando ? 'Abriendo…' : 'Abrir turno'}
                onPress={abrirTurno}
                disabled={guardando || !fondo.trim()}
              />
            </>
          )}
        </View>
      </ScrollView>

      <AlertModal
        visible={!!alerta}
        title={alerta?.titulo ?? ''}
        message={alerta?.mensaje ?? ''}
        tipo={alerta?.tipo}
        onClose={() => {
          const exito = alerta?.tipo === 'success';
          setAlerta(null);
          if (exito) router.back();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Centrado vertical como en inicio; paddingTop deja libre el header absoluto (avatar/menú).
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingTop: 120, paddingBottom: 24 },
  card: { borderRadius: 20, borderWidth: 1, padding: 28, gap: 14, alignItems: 'stretch' },
  iconCircle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  titulo: { fontWeight: '700', textAlign: 'center' },
  info: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  label: { fontSize: 14, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  estado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 10 },
  estadoTexto: { fontWeight: '700', fontSize: 15 },
  turnoFila: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  turnoSucursal: { fontWeight: '700', fontSize: 15 },
});
