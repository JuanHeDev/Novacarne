import AppTextField from '../../components/ui/AppTextField';
import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { ScrollView, StatusBar, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SkeletonList } from '../../components/ui/Skeleton';
import { useTheme } from '../../contexts/ThemeContext';
import Header from '../../components/Header';
import AlertModal from '../../components/AlertModal';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';
import { useTipografia } from '../../hooks/useTipografia';

interface Sucursal {
  id: string;
  nombre: string;
  dirección: string;
  telefono: string;
  is_active: boolean;
  deleted_at?: string | null;
}

export default function SucursalScreen() {
  const { width, isMobile, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();

  const [nombre, setNombre] = useState('');
  const [direccion, setDireccion] = useState('');
  const [telefono, setTelefono] = useState('');

  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mostrarEliminados, setMostrarEliminados] = useState(false);
  const [editSucursal, setEditSucursal] = useState<Sucursal | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editDireccion, setEditDireccion] = useState('');
  const [editTelefono, setEditTelefono] = useState('');

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');


  const cardWidth = isWeb ? 700 : isTablet ? 600 : width * 0.92;
  const titleSize = useTipografia().heading;

  const fetchSucursales = async () => {
    setCargando(true);
    const { data, error } = await supabase
      .from('sucursales')
      .select('*')
      .order('created_at', { ascending: false });
    if (!error && data) setSucursales(data);
    else if (error) console.error('Error fetching sucursales:', JSON.stringify(error, null, 2));
    setCargando(false);
  };

  const handleRegistrar = async () => {
    if (!nombre.trim() || !direccion.trim() || !telefono.trim()) {
      setAlertTitle('Campos incompletos');
      setAlertMessage('Todos los campos son obligatorios.');
      setAlertVisible(true);
      return;
    }

    const payload = { nombre: nombre.trim(), dirección: direccion.trim(), telefono: telefono.trim(), is_active: true };
    console.log('INSERT payload:', JSON.stringify(payload));

    const { data, error } = await supabase
      .from('sucursales')
      .insert(payload)
      .select()
      .single();

    if (error) {
      console.error('INSERT error:', JSON.stringify(error, null, 2));
      setAlertTitle('Error al registrar');
      setAlertMessage(`${error.message}${error.hint ? '\n\n' + error.hint : ''}${error.details ? '\n\n' + error.details : ''}`);
      setAlertVisible(true);
      return;
    }

    setSucursales([data, ...sucursales]);
    setNombre('');
    setDireccion('');
    setTelefono('');
  };

  const handleToggleActivo = async (id: string) => {
    const suc = sucursales.find(s => s.id === id);
    if (!suc) return;

    const { error } = await supabase
      .from('sucursales')
      .update({ is_active: !suc.is_active })
      .eq('id', id);

    if (error) {
      setAlertTitle('Error al cambiar estado');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    setSucursales(sucursales.map(s =>
      s.id === id ? { ...s, is_active: !s.is_active } : s
    ));
  };

  const handleEliminar = async (id: string) => {
    const { error } = await supabase
      .from('sucursales')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      setAlertTitle('Error al eliminar');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    setSucursales(sucursales.map(s =>
      s.id === id ? { ...s, deleted_at: new Date().toISOString() } : s
    ));
  };

  const handleRestaurar = async (id: string) => {
    const { error } = await supabase
      .from('sucursales')
      .update({ deleted_at: null })
      .eq('id', id);

    if (error) {
      setAlertTitle('Error al restaurar');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    setSucursales(sucursales.map(s =>
      s.id === id ? { ...s, deleted_at: null } : s
    ));
  };

  const openEdit = (s: Sucursal) => {
    setEditSucursal(s);
    setEditDireccion(s.dirección);
    setEditTelefono(s.telefono);
    setShowEditModal(true);
  };

  const handleGuardarEdit = async () => {
    if (!editDireccion.trim() || !editTelefono.trim() || !editSucursal) return;

    const { error } = await supabase
      .from('sucursales')
      .update({ dirección: editDireccion.trim(), telefono: editTelefono.trim() })
      .eq('id', editSucursal.id);

    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('Error al modificar');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSucursales(sucursales.map(s =>
      s.id === editSucursal!.id
        ? { ...s, dirección: editDireccion.trim(), telefono: editTelefono.trim() }
        : s
    ));
    setShowEditModal(false);
    setEditSucursal(null);
  };

  useEffect(() => { fetchSucursales(); }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* ——— FORMULARIO DE REGISTRO ——— */}
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Registrar Sucursal</Text>

          <Image source={require('../../assets/images/registros/sucursal.avif')} style={styles.cardImage} contentFit="contain" />

          <AppTextField
            
            placeholder="Nombre"
            value={nombre}
            onChangeText={setNombre}
          />
          <AppTextField
            
            placeholder="Dirección"
            value={direccion}
            onChangeText={setDireccion}
          />
          <AppTextField
            
            placeholder="Teléfono"
            value={telefono}
            onChangeText={setTelefono}
            keyboardType="phone-pad"
          />

          <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.accent }]} onPress={handleRegistrar}>
            <MaterialCommunityIcons name="store-plus" size={20} color="#fff" />
            <Text style={styles.primaryBtnText}>Registrar</Text>
          </TouchableOpacity>
        </View>

        {/* ——— TABLA DE SUCURSALES EXISTENTES ——— */}
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth, marginTop: 20 }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Sucursales existentes</Text>

          <View style={styles.filtroRow}>
            <Text style={[styles.filtroLabel, { color: colors.text }]}>Mostrar eliminados</Text>
            <Switch
              value={mostrarEliminados}
              onValueChange={setMostrarEliminados}
              trackColor={{ false: colors.muted, true: colors.accent }}
              thumbColor={mostrarEliminados ? colors.onAccent : colors.border}
            />
          </View>

          {cargando ? (
            <SkeletonList count={3} height={72} />
          ) : sucursales.filter(s => mostrarEliminados || !s.deleted_at).length === 0 ? (
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: fuentes.small }}>
              {sucursales.length === 0
                ? 'No hay sucursales registradas aún.'
                : 'No hay sucursales que coincidan con los filtros.'}
            </Text>
          ) : (
            sucursales.filter(s => mostrarEliminados || !s.deleted_at).map(s => (
              <View key={s.id} style={[styles.sucursalRow, { borderBottomColor: colors.accent + '33', opacity: s.deleted_at ? 0.5 : 1 }]}>
                <View style={styles.sucursalInfo}>
                  <Text style={[styles.sucursalNombre, { color: colors.text }]}>
                    {s.nombre}
                    {s.deleted_at ? (
                      <Text style={{ color: colors.danger, fontSize: fuentes.caption, fontWeight: 'normal' }}> (Eliminado)</Text>
                    ) : null}
                  </Text>
                  <Text style={[styles.sucursalDetalle, { color: colors.text + '99' }]}>{s.dirección} · {s.telefono}</Text>
                </View>
                <View style={styles.sucursalAcciones}>
                  {s.deleted_at ? (
                    <TouchableOpacity accessibilityLabel="Restaurar sucursal" style={[styles.accionBtn, { backgroundColor: '#27ae6022' }]} onPress={() => handleRestaurar(s.id)}>
                      <MaterialCommunityIcons name="restore" size={16} color="#27ae60" />
                    </TouchableOpacity>
                  ) : (
                    <>
                      <TouchableOpacity accessibilityLabel="Cambiar estado de la sucursal"
                        style={[styles.activoBtn, { backgroundColor: s.is_active ? '#2ecc7122' : '#e74c3c22' }]}
                        onPress={() => handleToggleActivo(s.id)}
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
                      <TouchableOpacity accessibilityLabel="Eliminar sucursal" style={[styles.accionBtn, { backgroundColor: '#e74c3c22' }]} onPress={() => handleEliminar(s.id)}>
                        <MaterialCommunityIcons name="delete" size={16} color="#e74c3c" />
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* ——— MODAL DE EDICIÓN ——— */}
      <AppModal visible={showEditModal} onRequestClose={() => setShowEditModal(false)} width={isMobile ? width * 0.9 : 450} style={modalStyles.content}>
        <Text style={[modalStyles.title, { color: colors.text }]}>Modificar Sucursal</Text>
        <Text style={[modalStyles.subtitle, { color: colors.text + '99' }]}>{editSucursal?.nombre}</Text>

        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Dirección</Text>
        <AppTextField
          placeholder="Dirección"
          value={editDireccion}
          onChangeText={setEditDireccion}
        />
        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Teléfono</Text>
        <AppTextField
          placeholder="Teléfono"
          value={editTelefono}
          onChangeText={setEditTelefono}
          keyboardType="phone-pad"
        />

        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setShowEditModal(false)} style={{ flex: 1 }} />
          <PrimaryButton label="Guardar" onPress={handleGuardarEdit} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  card: {
    borderRadius: 20,
    padding: 24,
    alignSelf: 'center',
    gap: 14,
  },
  cardTitle: {
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 4,
  },
  cardImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignSelf: 'center',
    marginBottom: 4,
    borderWidth: 2,
    borderColor: '#170c79',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    width: '100%',
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
  sucursalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 12,
    width: '100%',
  },
  sucursalInfo: {
    flex: 1,
  },
  sucursalNombre: {
    fontSize: fuentes.bodyLg,
    fontWeight: '600',
  },
  sucursalDetalle: {
    fontSize: fuentes.small,
    marginTop: 2,
  },
  sucursalAcciones: {
    flexDirection: 'row',
    gap: 8,
  },
  activoBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  accionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filtroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 8,
  },
  filtroLabel: {
    fontSize: fuentes.small,
    fontWeight: '600',
  },
});

const modalStyles = StyleSheet.create({
  content: {
    borderRadius: 20,
    padding: 24,
    gap: 8,
    alignItems: 'center',
    maxHeight: '85%',
    width: '90%',
  },
  title: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: fuentes.body,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: fuentes.small,
    fontWeight: '600',
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 8,
  },
});
