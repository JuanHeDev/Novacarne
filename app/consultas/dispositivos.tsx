import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AlertModal from '../../components/AlertModal';
import Header from '../../components/Header';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useTheme } from '../../contexts/ThemeContext';
import { getDispositivoId } from '../../lib/dispositivoId';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';

interface Dispositivo {
  id: string;
  dispositivo_id: string;
  nombre: string;
  activo: boolean;
  sucursal_id: string | null;
  sucursales: { nombre: string } | null;
}
interface Sucursal { id: string; nombre: string }

// Administración de dispositivos autorizados para caja. Se registra el dispositivo desde el que se abre esta pantalla.
export default function Dispositivos() {
  const { isDark, colors } = useTheme();
  const [miId, setMiId] = useState<string | null>(null);
  const [lista, setLista] = useState<Dispositivo[]>([]);
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [nombre, setNombre] = useState('');
  const [sucursalId, setSucursalId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [alerta, setAlerta] = useState<{ titulo: string; mensaje: string; tipo: 'success' | 'error' } | null>(null);

  const cargar = async () => {
    const { data } = await supabase
      .from('dispositivos_autorizados')
      .select('id, dispositivo_id, nombre, activo, sucursal_id, sucursales(nombre)')
      .order('created_at', { ascending: false });
    setLista((data as unknown as Dispositivo[]) ?? []);
  };

  useEffect(() => {
    getDispositivoId().then(setMiId);
    supabase.from('sucursales').select('id, nombre').is('deleted_at', null).order('nombre')
      .then(({ data }) => setSucursales(data ?? []));
    cargar();
  }, []);

  const registrarEste = async () => {
    if (!miId || !nombre.trim()) return;
    setGuardando(true);
    const { error } = await supabase.from('dispositivos_autorizados').insert({
      dispositivo_id: miId, nombre: nombre.trim(), sucursal_id: sucursalId,
    });
    setGuardando(false);
    if (error) {
      const yaRegistrado = error.code === '23505';
      setAlerta({
        titulo: yaRegistrado ? 'Ya registrado' : 'No se pudo registrar',
        mensaje: yaRegistrado ? 'Este dispositivo ya está en la lista.' : error.message,
        tipo: 'error',
      });
      return;
    }
    setNombre('');
    setAlerta({ titulo: 'Dispositivo registrado', mensaje: 'Ya puede usar caja desde este equipo.', tipo: 'success' });
    cargar();
  };

  const alternarActivo = async (d: Dispositivo) => {
    const { error } = await supabase.from('dispositivos_autorizados').update({ activo: !d.activo }).eq('id', d.id);
    if (error) setAlerta({ titulo: 'Error', mensaje: error.message, tipo: 'error' });
    else cargar();
  };

  const chip = (activo: boolean) => ({
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, borderWidth: 1.5, borderColor: colors.accent,
    backgroundColor: activo ? colors.accent : 'transparent',
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.wrapper]}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.accent + '55' }]}>
            <Text style={[styles.titulo, { color: colors.text }]}>Registrar este dispositivo</Text>
            <Text style={{ color: colors.muted, fontSize: fuentes.small }}>
              Abre esta pantalla desde el equipo que quieres autorizar para caja (tableta o computadora). Los teléfonos no pueden operar caja.
            </Text>
            <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>ID: {miId ? `${miId.slice(0, 8)}…` : '—'}</Text>
            <TextInput
              value={nombre}
              onChangeText={setNombre}
              placeholder="Nombre (ej. Caja Blvd tableta 1)"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
            />
            <Text style={{ color: colors.text, fontWeight: '600' }}>Sucursal</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <TouchableOpacity onPress={() => setSucursalId(null)} style={chip(sucursalId === null)}>
                <Text style={{ color: sucursalId === null ? colors.onAccent : colors.accent, fontWeight: '600' }}>Cualquiera</Text>
              </TouchableOpacity>
              {sucursales.map(s => (
                <TouchableOpacity key={s.id} onPress={() => setSucursalId(s.id)} style={chip(sucursalId === s.id)}>
                  <Text style={{ color: sucursalId === s.id ? colors.onAccent : colors.accent, fontWeight: '600' }}>{s.nombre}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <PrimaryButton label={guardando ? 'Registrando…' : 'Registrar este dispositivo'} disabled={guardando || !nombre.trim() || !miId} onPress={registrarEste} />
          </View>

          <Text style={[styles.subtitulo, { color: colors.text }]}>Dispositivos registrados</Text>
          {lista.length === 0 ? (
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12 }}>Aún no hay dispositivos registrados.</Text>
          ) : lista.map(d => (
            <View key={d.id} style={[styles.fila, { backgroundColor: colors.card, borderColor: colors.accent + '33' }]}>
              <MaterialCommunityIcons name="tablet" size={24} color={d.activo ? colors.accent : colors.muted} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>{d.nombre}</Text>
                <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>
                  {d.sucursales?.nombre ?? 'Cualquier sucursal'} · {d.dispositivo_id.slice(0, 8)}…
                </Text>
              </View>
              <TouchableOpacity onPress={() => alternarActivo(d)} style={chip(d.activo)}>
                <Text style={{ color: d.activo ? colors.onAccent : colors.accent, fontWeight: '600', fontSize: 12 }}>
                  {d.activo ? 'Activo' : 'Inactivo'}
                </Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      </ScrollView>
      <AlertModal
        visible={!!alerta}
        title={alerta?.titulo ?? ''}
        message={alerta?.mensaje ?? ''}
        tipo={alerta?.tipo}
        onClose={() => setAlerta(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { alignItems: 'center', padding: 16, paddingBottom: 32 },
  wrapper: { width: '100%', maxWidth: 640, gap: 12 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  titulo: { fontSize: fuentes.heading, fontWeight: '700' },
  subtitulo: { fontSize: fuentes.heading, fontWeight: '700', marginTop: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, borderWidth: 1, padding: 12 },
});
