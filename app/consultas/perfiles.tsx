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
const roles = ['administrador', 'cajero', 'tablajero'];

interface SucursalOption {
  id: string;
  nombre: string;
}

interface Perfil {
  id: string;
  nombre_completo: string;
  rol: string | null;
  sucursal_id: string | null;
  activo: boolean;
  sucursal_nombre: string;
}

/**
 * Consulta de perfiles con edición y habilitar/deshabilitar, exclusiva de administradores.
 * El guard evita el acceso por URL directa; la protección real
 * de los datos está en las políticas RLS (supabase/migrations) y la
 * Edge Function cambiar-estado-usuario valida al admin del lado del servidor.
 */
export default function ConsultaPerfiles() {
  const { isDark, colors } = useTheme();
  const { width, isMobile, isWeb, isTablet } = useBreakpoint();
  const titleSize = useTipografia().heading;
  const cardWidth = isWeb ? 700 : isTablet ? 600 : width * 0.92;

  const [estado, setEstado] = useState<'cargando' | 'permitido' | 'denegado'>('cargando');
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [sucursales, setSucursales] = useState<SucursalOption[]>([]);
  const [cargando, setCargando] = useState(true);

  const [editPerfil, setEditPerfil] = useState<Perfil | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editNombre, setEditNombre] = useState('');
  const [editRol, setEditRol] = useState('');
  const [editSucursalId, setEditSucursalId] = useState('');

  const [toggleTarget, setToggleTarget] = useState<Perfil | null>(null);
  const [borrarTarget, setBorrarTarget] = useState<Perfil | null>(null);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerItems, setPickerItems] = useState<string[]>([]);
  const [pickerValues, setPickerValues] = useState<string[]>([]);
  const [pickerTitle, setPickerTitle] = useState('');
  const [pickerTarget, setPickerTarget] = useState<'rol' | 'sucursal' | null>(null);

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
    (async () => {
      const { data: sucData } = await supabase
        .from('sucursales')
        .select('id, nombre')
        .is('deleted_at', null)
        .eq('is_active', true);
      const sucs: SucursalOption[] = sucData || [];
      setSucursales(sucs);

      const { data, error } = await supabase
        .from('perfiles')
        .select('id, nombre_completo, rol, sucursal_id, activo')
        .is('deleted_at', null)
        .order('nombre_completo', { ascending: true });
      if (error) {
        console.error('Error fetching perfiles:', JSON.stringify(error, null, 2));
      } else if (data) {
        setPerfiles(data.map(p => ({
          ...p,
          sucursal_nombre: sucs.find(s => s.id === p.sucursal_id)?.nombre || '',
        })));
      }
      setCargando(false);
    })();
  }, [estado]);

  const openEdit = (p: Perfil) => {
    setEditPerfil(p);
    setEditNombre(p.nombre_completo || '');
    setEditRol(p.rol || '');
    setEditSucursalId(p.sucursal_id || '');
    setShowEditModal(true);
  };

  const handleGuardarEdit = async () => {
    if (!editNombre.trim() || !editRol || !editPerfil) return;

    const { error } = await supabase
      .from('perfiles')
      .update({
        nombre_completo: editNombre.trim(),
        rol: editRol,
        sucursal_id: editSucursalId || null,
      })
      .eq('id', editPerfil.id);

    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('Error al modificar');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setPerfiles(perfiles.map(p =>
      p.id === editPerfil.id
        ? { ...p, nombre_completo: editNombre.trim(), rol: editRol, sucursal_id: editSucursalId || null, sucursal_nombre: sucursales.find(s => s.id === editSucursalId)?.nombre || '' }
        : p
    ));
    setShowEditModal(false);
    setEditPerfil(null);
  };

  const handleToggleActivo = async () => {
    if (!toggleTarget) return;
    const nuevoEstado = !toggleTarget.activo;

    const { error } = await supabase.functions.invoke('cambiar-estado-usuario', {
      body: { id: toggleTarget.id, activo: nuevoEstado },
    });
    const objetivo = toggleTarget;
    setToggleTarget(null);

    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('No se pudo cambiar el estado');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setPerfiles(prev => prev.map(p => p.id === objetivo.id ? { ...p, activo: nuevoEstado } : p));
  };

  const handleBorrar = async () => {
    if (!borrarTarget) return;
    const objetivo = borrarTarget;

    const { error } = await supabase.functions.invoke('cambiar-estado-usuario', {
      body: { id: objetivo.id, borrar: true },
    });
    setBorrarTarget(null);

    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('No se pudo eliminar el perfil');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setPerfiles(prev => prev.filter(p => p.id !== objetivo.id));
  };

  const pickerSelect = (label: string) => {
    if (pickerTarget === 'rol') setEditRol(label);
    else if (pickerTarget === 'sucursal') setEditSucursalId(pickerValues[pickerItems.indexOf(label)] || '');
    setPickerVisible(false);
  };

  const abrirPickerRol = () => {
    setPickerItems(roles);
    setPickerValues([]);
    setPickerTitle('Seleccionar rol');
    setPickerTarget('rol');
    setPickerVisible(true);
  };

  const abrirPickerSucursal = () => {
    setPickerItems(sucursales.map(s => s.nombre));
    setPickerValues(sucursales.map(s => s.id));
    setPickerTitle('Seleccionar sucursal');
    setPickerTarget('sucursal');
    setPickerVisible(true);
  };

  if (estado === 'denegado') return <Redirect href="/consultas" />;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Perfiles existentes</Text>

          {estado === 'cargando' || cargando ? (
            <SkeletonList count={3} height={72} />
          ) : perfiles.length === 0 ? (
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: fuentes.small }}>
              No hay perfiles registrados aún.
            </Text>
          ) : (
            perfiles.map(p => (
              <View key={p.id} style={[styles.perfilRow, { borderBottomColor: colors.accent + '33', opacity: p.activo ? 1 : 0.6 }]}>
                <MaterialCommunityIcons name="account" size={22} color={colors.accent} />
                <View style={styles.perfilInfo}>
                  <Text style={[styles.perfilNombre, { color: colors.text }]}>{p.nombre_completo}</Text>
                  <Text style={[styles.perfilDetalle, { color: colors.text + '99' }]}>
                    {p.rol || 'Sin rol'} · {p.sucursal_nombre || 'Sin sucursal'}
                  </Text>
                  {!p.activo && <Text style={styles.deshabilitado}>Deshabilitado</Text>}
                </View>
                <TouchableOpacity accessibilityLabel="Editar perfil" style={[styles.accionBtn, { backgroundColor: colors.accent + '22' }]} onPress={() => openEdit(p)}>
                  <MaterialCommunityIcons name="pencil" size={16} color={colors.accent} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityLabel={p.activo ? 'Deshabilitar usuario' : 'Habilitar usuario'}
                  style={[styles.accionBtn, { backgroundColor: p.activo ? '#e74c3c22' : colors.accent + '22' }]}
                  onPress={() => setToggleTarget(p)}
                >
                  <MaterialCommunityIcons
                    name={p.activo ? 'account-off' : 'account-check'}
                    size={16}
                    color={p.activo ? '#e74c3c' : colors.accent}
                  />
                </TouchableOpacity>
                <TouchableOpacity accessibilityLabel="Eliminar perfil" style={[styles.accionBtn, { backgroundColor: '#e74c3c22' }]} onPress={() => setBorrarTarget(p)}>
                  <MaterialCommunityIcons name="delete" size={16} color="#e74c3c" />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* ——— MODAL DE EDICIÓN ——— */}
      <AppModal visible={showEditModal} onRequestClose={() => setShowEditModal(false)} width={isMobile ? width * 0.9 : 450} style={styles.modalContent}>
        <Text style={[styles.modalTitle, { color: colors.text }]}>Modificar Perfil</Text>
        <Text style={[styles.modalSubtitle, { color: colors.text + '99' }]}>{editPerfil?.nombre_completo}</Text>

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Nombre completo</Text>
        <AppTextField placeholder="Nombre completo" value={editNombre} onChangeText={setEditNombre} />

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Rol</Text>
        <TouchableOpacity style={[styles.dropdown, { borderColor: colors.accent }]} onPress={abrirPickerRol}>
          <View style={styles.dropdownLeft}>
            <MaterialCommunityIcons name="badge-account" size={20} color={colors.accent} />
            <Text style={[editRol ? { color: colors.text } : { color: colors.muted }, { fontSize: fuentes.body }]}>
              {editRol || 'Rol'}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.fieldLabel, { color: colors.text }]}>Sucursal</Text>
        <TouchableOpacity style={[styles.dropdown, { borderColor: colors.accent }]} onPress={abrirPickerSucursal}>
          <View style={styles.dropdownLeft}>
            <MaterialCommunityIcons name="store" size={20} color={colors.accent} />
            <Text style={[editSucursalId ? { color: colors.text } : { color: colors.muted }, { fontSize: fuentes.body }]}>
              {sucursales.find(s => s.id === editSucursalId)?.nombre || 'Sucursal'}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.modalButtons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setShowEditModal(false)} style={{ flex: 1 }} />
          <PrimaryButton label="Guardar" onPress={handleGuardarEdit} style={{ flex: 1 }} />
        </View>
      </AppModal>

      {/* ——— CONFIRMACIÓN HABILITAR / DESHABILITAR ——— */}
      <AppModal visible={toggleTarget !== null} onRequestClose={() => setToggleTarget(null)} width={isMobile ? width * 0.9 : 400} style={styles.modalContent}>
        <MaterialCommunityIcons
          name={toggleTarget?.activo ? 'account-off' : 'account-check'}
          size={48}
          color={toggleTarget?.activo ? '#e74c3c' : colors.accent}
        />
        <Text style={[styles.modalTitle, { color: colors.text, marginTop: 8 }]}>
          {toggleTarget?.activo ? 'Deshabilitar usuario' : 'Habilitar usuario'}
        </Text>
        <Text style={{ color: colors.text + '99', textAlign: 'center', fontSize: fuentes.small }}>
          {toggleTarget?.activo
            ? `${toggleTarget?.nombre_completo} no podrá iniciar sesión hasta que lo habilites de nuevo.`
            : `${toggleTarget?.nombre_completo} podrá volver a iniciar sesión.`}
        </Text>
        <View style={styles.modalButtons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setToggleTarget(null)} style={{ flex: 1 }} />
          <PrimaryButton
            variant={toggleTarget?.activo ? 'danger' : 'solid'}
            label={toggleTarget?.activo ? 'Deshabilitar' : 'Habilitar'}
            onPress={handleToggleActivo}
            style={{ flex: 1 }}
          />
        </View>
      </AppModal>

      {/* ——— CONFIRMACIÓN DE BORRADO ——— */}
      <AppModal visible={borrarTarget !== null} onRequestClose={() => setBorrarTarget(null)} width={isMobile ? width * 0.9 : 400} style={styles.modalContent}>
        <MaterialCommunityIcons name="alert-circle" size={48} color="#e74c3c" />
        <Text style={[styles.modalTitle, { color: colors.text, marginTop: 8 }]}>Eliminar perfil</Text>
        <Text style={{ color: colors.text + '99', textAlign: 'center', fontSize: fuentes.small }}>
          ¿Eliminar a {borrarTarget?.nombre_completo}? Se ocultará del sistema y no podrá iniciar sesión. Esta acción no se puede deshacer desde la app.
        </Text>
        <View style={styles.modalButtons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setBorrarTarget(null)} style={{ flex: 1 }} />
          <PrimaryButton variant="danger" label="Eliminar" onPress={handleBorrar} style={{ flex: 1 }} />
        </View>
      </AppModal>

      {/* ——— PICKER ——— */}
      <AppModal visible={pickerVisible} onRequestClose={() => setPickerVisible(false)} width={isMobile ? width * 0.8 : 350} style={styles.modalContent}>
        <Text style={[styles.modalTitle, { color: colors.text }]}>{pickerTitle}</Text>
        {pickerItems.map(item => (
          <TouchableOpacity key={item} style={[styles.pickerItem, { borderBottomColor: colors.accent + '22' }]} onPress={() => pickerSelect(item)}>
            <Text style={[styles.pickerItemText, { color: colors.text }]}>{item}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={[styles.pickerCancel, { borderTopColor: colors.accent + '22' }]} onPress={() => setPickerVisible(false)}>
          <Text style={[styles.pickerCancelText, { color: colors.accent }]}>Cancelar</Text>
        </TouchableOpacity>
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
  perfilRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1 },
  perfilInfo: { flex: 1 },
  perfilNombre: { fontSize: fuentes.body, fontWeight: '600' },
  perfilDetalle: { fontSize: fuentes.small, marginTop: 2 },
  deshabilitado: { color: '#e74c3c', fontSize: fuentes.small, fontWeight: '600', marginTop: 2 },
  accionBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  modalContent: { borderRadius: 20, padding: 24, gap: 12, alignItems: 'center' },
  modalTitle: { fontSize: fuentes.heading, fontWeight: 'bold', textAlign: 'center' },
  modalSubtitle: { fontSize: fuentes.small, textAlign: 'center' },
  modalButtons: { flexDirection: 'row', gap: 12, width: '100%', marginTop: 8 },
  fieldLabel: { alignSelf: 'flex-start', fontSize: fuentes.small, fontWeight: '600' },
  dropdown: {
    width: '100%',
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pickerItem: { width: '100%', paddingVertical: 14, borderBottomWidth: 1 },
  pickerItemText: { fontSize: fuentes.body, textAlign: 'center' },
  pickerCancel: { width: '100%', paddingVertical: 14, borderTopWidth: 1, marginTop: 4 },
  pickerCancelText: { fontSize: fuentes.body, fontWeight: '600', textAlign: 'center' },
});
