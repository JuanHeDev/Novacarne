import AppModal from '../../components/ui/AppModal';
import AppTextField from '../../components/ui/AppTextField';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AlertModal from '../../components/AlertModal';
import Header from '../../components/Header';
import { SkeletonList } from '../../components/ui/Skeleton';
import { useTheme } from '../../contexts/ThemeContext';
import { getPerfil } from '../../lib/perfil';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';
import { useTipografia } from '../../hooks/useTipografia';

const ROL_ADMIN = 'administrador';

interface Sucursal {
  id: string;
  nombre: string;
  dirección: string | null;
  telefono: string | null;
  is_active: boolean;
}

/**
 * Sucursales con edición, habilitar/deshabilitar y eliminar.
 * Exclusiva de administradores: el guard evita el acceso por URL directa y
 * las políticas RLS de `sucursales` solo permiten escribir a admins.
 */
export default function ConsultaSucursales() {
  const { isDark, colors } = useTheme();
  const { width, isMobile, isWeb, isTablet } = useBreakpoint();
  const titleSize = useTipografia().heading;
  const cardWidth = isWeb ? 900 : isTablet ? 760 : width * 0.94;

  const [estado, setEstado] = useState<'cargando' | 'permitido' | 'denegado'>('cargando');
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [cargando, setCargando] = useState(true);

  const [editSucursal, setEditSucursal] = useState<Sucursal | null>(null);
  const [borrarTarget, setBorrarTarget] = useState<Sucursal | null>(null);
  const [editDireccion, setEditDireccion] = useState('');
  const [editTelefono, setEditTelefono] = useState('');

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  useEffect(() => {
    let activo = true;
    getPerfil()
      .then(perfil => {
        if (activo) setEstado(perfil?.rol === ROL_ADMIN ? 'permitido' : 'denegado');
      })
      .catch(() => {
        if (activo) setEstado('denegado');
      });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    if (estado !== 'permitido') return;
    supabase
      .from('sucursales')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error('Error fetching sucursales:', JSON.stringify(error, null, 2));
        else setSucursales((data as Sucursal[]) || []);
        setCargando(false);
      });
  }, [estado]);

  const mostrarError = (titulo: string, mensaje: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setAlertTitle(titulo);
    setAlertMessage(mensaje);
    setAlertVisible(true);
  };

  const handleToggleActivo = async (s: Sucursal) => {
    const { error } = await supabase
      .from('sucursales')
      .update({ is_active: !s.is_active })
      .eq('id', s.id);

    if (error) {
      mostrarError('Error al cambiar estado', error.message);
      return;
    }
    setSucursales(prev => prev.map(x => x.id === s.id ? { ...x, is_active: !s.is_active } : x));
  };

  const handleEliminar = async () => {
    if (!borrarTarget) return;
    const objetivo = borrarTarget;
    setBorrarTarget(null);

    const { error } = await supabase
      .from('sucursales')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', objetivo.id);

    if (error) {
      mostrarError('Error al eliminar', error.message);
      return;
    }
    setSucursales(prev => prev.filter(x => x.id !== objetivo.id));
  };

  const openEdit = (s: Sucursal) => {
    setEditSucursal(s);
    setEditDireccion(s.dirección || '');
    setEditTelefono(s.telefono || '');
  };

  const handleGuardarEdit = async () => {
    if (!editDireccion.trim() || !editTelefono.trim() || !editSucursal) return;

    const { error } = await supabase
      .from('sucursales')
      .update({ dirección: editDireccion.trim(), telefono: editTelefono.trim() })
      .eq('id', editSucursal.id);

    if (error) {
      mostrarError('Error al modificar', error.message);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const objetivo = editSucursal;
    setSucursales(prev => prev.map(x =>
      x.id === objetivo.id ? { ...x, dirección: editDireccion.trim(), telefono: editTelefono.trim() } : x
    ));
    setEditSucursal(null);
  };

  if (estado === 'denegado') return <Redirect href="/consultas" />;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.card, { backgroundColor: isDark ? '#2a3a4d' : '#e3f4f7', width: cardWidth }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Sucursales existentes</Text>

          {estado === 'cargando' || cargando ? (
            <SkeletonList count={3} height={72} />
          ) : sucursales.length === 0 ? (
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: fuentes.small }}>
              No hay sucursales registradas aún.
            </Text>
          ) : (
            sucursales.map(s => (
              <View key={s.id} style={[styles.sucursalRow, { backgroundColor: colors.card, borderColor: colors.accent + '33' }]}>
                <View style={[styles.sucursalIcono, { backgroundColor: colors.accent + '22' }]}>
                  <MaterialCommunityIcons name="store" size={22} color={colors.accent} />
                </View>
                <View style={styles.sucursalInfo}>
                  <Text style={[styles.sucursalNombre, { color: colors.text }]}>{s.nombre}</Text>
                  <Text style={[styles.sucursalDetalle, { color: colors.text + '99' }]}>{s.dirección} · {s.telefono}</Text>
                  {!s.is_active && <Text style={styles.deshabilitada}>Deshabilitada</Text>}
                </View>
                <View style={styles.sucursalAcciones}>
                  <TouchableOpacity accessibilityLabel="Cambiar estado de la sucursal"
                    style={[styles.accionBtn, { backgroundColor: s.is_active ? '#2ecc7122' : '#e74c3c22' }]}
                    onPress={() => handleToggleActivo(s)}
                  >
                    <MaterialCommunityIcons
                      name={s.is_active ? 'check-circle' : 'close-circle'}
                      size={18}
                      color={s.is_active ? colors.success : colors.danger}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityLabel="Editar sucursal" style={[styles.accionBtn, { backgroundColor: colors.accent + '22' }]} onPress={() => openEdit(s)}>
                    <MaterialCommunityIcons name="pencil" size={16} color={colors.accent} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityLabel="Eliminar sucursal" style={[styles.accionBtn, { backgroundColor: '#e74c3c22' }]} onPress={() => setBorrarTarget(s)}>
                    <MaterialCommunityIcons name="delete" size={16} color="#e74c3c" />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* ——— CONFIRMACIÓN DE ELIMINACIÓN ——— */}
      <AppModal visible={borrarTarget !== null} onRequestClose={() => setBorrarTarget(null)} width={isMobile ? width * 0.9 : 400} style={styles.modalContent}>
        <MaterialCommunityIcons name="alert-circle" size={48} color="#e74c3c" />
        <Text style={[styles.modalTitle, { color: colors.text }]}>Eliminar sucursal</Text>
        <Text style={{ color: colors.text + '99', textAlign: 'center', fontSize: fuentes.small }}>
          ¿Eliminar {borrarTarget?.nombre}? Dejará de aparecer en el sistema. Esta acción no se puede deshacer desde la app.
        </Text>
        <View style={styles.modalButtons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setBorrarTarget(null)} style={{ flex: 1 }} />
          <PrimaryButton variant="danger" label="Eliminar" onPress={handleEliminar} style={{ flex: 1 }} />
        </View>
      </AppModal>

      {/* ——— MODAL DE EDICIÓN ——— */}
      <AppModal visible={editSucursal !== null} onRequestClose={() => setEditSucursal(null)} width={isMobile ? width * 0.9 : 450} style={styles.modalContent}>
        <Text style={[styles.modalTitle, { color: colors.text }]}>Modificar Sucursal</Text>
        <Text style={[styles.modalSubtitle, { color: colors.text + '99' }]}>{editSucursal?.nombre}</Text>

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Dirección</Text>
        <AppTextField placeholder="Dirección" value={editDireccion} onChangeText={setEditDireccion} />

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Teléfono</Text>
        <AppTextField placeholder="Teléfono" value={editTelefono} onChangeText={setEditTelefono} keyboardType="phone-pad" />

        <View style={styles.modalButtons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setEditSucursal(null)} style={{ flex: 1 }} />
          <PrimaryButton label="Guardar" onPress={handleGuardarEdit} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { alignItems: 'center', padding: 16 },
  card: { borderRadius: 20, padding: 24, marginTop: 20 },
  cardTitle: { fontWeight: 'bold', marginBottom: 12 },
  sucursalRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginBottom: 12, borderRadius: 14, borderWidth: 1, width: '100%' },
  sucursalIcono: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  sucursalInfo: { flex: 1 },
  sucursalNombre: { fontSize: fuentes.body, fontWeight: '600' },
  sucursalDetalle: { fontSize: fuentes.small, marginTop: 2 },
  deshabilitada: { color: '#e74c3c', fontSize: fuentes.small, fontWeight: '600', marginTop: 2 },
  sucursalAcciones: { flexDirection: 'row', gap: 8 },
  accionBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  modalContent: { borderRadius: 20, padding: 24, gap: 12, alignItems: 'center' },
  modalTitle: { fontSize: fuentes.heading, fontWeight: 'bold', textAlign: 'center' },
  modalSubtitle: { fontSize: fuentes.small, textAlign: 'center' },
  modalButtons: { flexDirection: 'row', gap: 12, width: '100%', marginTop: 8 },
  fieldLabel: { alignSelf: 'flex-start', fontSize: fuentes.small, fontWeight: '600' },
});
