import AppTextField from '../../components/ui/AppTextField';
import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SkeletonList } from '../../components/ui/Skeleton';
import { useTheme } from '../../contexts/ThemeContext';
import Header from '../../components/Header';
import AlertModal from '../../components/AlertModal';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';
import { useTipografia } from '../../hooks/useTipografia';

const roles = ['administrador', 'cajero', 'tablajero'];

interface SucursalOption {
  id: string;
  nombre: string;
}

interface Perfil {
  id: string;
  nombre_completo: string;
  email?: string;
  rol: string;
  sucursal_id: string | null;
  sucursal_nombre?: string;
}

export default function PerfilScreen() {
  const { width, isMobile, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();

  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [sucursales, setSucursales] = useState<SucursalOption[]>([]);
  const [cargando, setCargando] = useState(true);

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rol, setRol] = useState('');
  const [sucursalId, setSucursalId] = useState('');

  const [editPerfil, setEditPerfil] = useState<Perfil | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editNombre, setEditNombre] = useState('');
  const [editRol, setEditRol] = useState('');
  const [editSucursalId, setEditSucursalId] = useState('');

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerItems, setPickerItems] = useState<string[]>([]);
  const [pickerValues, setPickerValues] = useState<string[]>([]);
  const [pickerTitle, setPickerTitle] = useState('');
  const [pickerTarget, setPickerTarget] = useState<'rol' | 'sucursal' | 'editRol' | 'editSucursal' | null>(null);

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Perfil | null>(null);


  const cardWidth = isWeb ? 700 : isTablet ? 600 : width * 0.92;
  const titleSize = useTipografia().heading;

  const init = async () => {
    setCargando(true);

    const { data: sucData, error: sucError } = await supabase
      .from('sucursales')
      .select('id, nombre')
      .is('deleted_at', null)
      .eq('is_active', true);
    if (sucError) {
      setAlertTitle('Error al cargar sucursales');
      setAlertMessage(sucError.message);
      setAlertVisible(true);
    }
    const sucs = sucData || [];
    setSucursales(sucs);

    const { data, error } = await supabase
      .from('perfiles')
      .select('id, nombre_completo, rol, sucursal_id')
      .is('deleted_at', null)
      .order('nombre_completo', { ascending: true });
    if (error) {
      setAlertTitle('Error al cargar perfiles');
      setAlertMessage(`${error.message}\n\nCódigo: ${error.code || 'N/A'}\nDetalle: ${error.details || 'N/A'}`);
      setAlertVisible(true);
    } else if (data) {
      setPerfiles(data.map(p => ({
        ...p,
        sucursal_nombre: sucs.find(s => s.id === p.sucursal_id)?.nombre || '',
      })));
    }
    setCargando(false);
  };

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
      p.id === editPerfil!.id
        ? { ...p, nombre_completo: editNombre.trim(), rol: editRol, sucursal_id: editSucursalId || null, sucursal_nombre: sucursales.find(s => s.id === editSucursalId)?.nombre || '' }
        : p
    ));
    setShowEditModal(false);
    setEditPerfil(null);
  };

  const handleEliminar = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase
      .from('perfiles')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', deleteTarget.id);
    if (error) {
      setAlertTitle('Error al eliminar');
      setAlertMessage(error.message);
      setAlertVisible(true);
    } else {
      setPerfiles(perfiles.filter(p => p.id !== deleteTarget.id));
    }
    setDeleteConfirmVisible(false);
    setDeleteTarget(null);
  };

  const handleRegistrar = async () => {
    if (!nombre.trim() || !email.trim() || !password.trim() || !rol) return;

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      setAlertTitle('Error de sesión');
      setAlertMessage('Debes iniciar sesión para registrar usuarios');
      setAlertVisible(true);
      return;
    }

    const { data: fnData, error: fnError } = await supabase.functions.invoke('crear-usuario', {
      headers: { Authorization: `Bearer ${token}` },
      body: {
        email: email.trim(),
        password,
        nombre_completo: nombre.trim(),
        rol,
        sucursal_id: sucursalId || null,
      },
    });

    if (fnError) {
      let mensaje = 'Error desconocido';
      try {
        const body = await fnError.context.json();
        mensaje = body?.error || mensaje;
      } catch {}
      setAlertTitle('Error al crear usuario');
      setAlertMessage(mensaje);
      setAlertVisible(true);
      return;
    }

    if (!fnData?.success) {
      setAlertTitle('Error al crear usuario');
      setAlertMessage(fnData?.error || 'Error desconocido');
      setAlertVisible(true);
      return;
    }

    setNombre('');
    setEmail('');
    setPassword('');
    setRol('');
    setSucursalId('');
    setAlertTitle('Perfil registrado');
    setAlertMessage(`Usuario ${email.trim()} creado exitosamente`);
    setAlertVisible(true);
    init();
  };

  const pickerSelect = (label: string) => {
    if (pickerTarget === 'rol') setRol(label);
    else if (pickerTarget === 'sucursal') setSucursalId(pickerValues[pickerItems.indexOf(label)] || '');
    else if (pickerTarget === 'editRol') setEditRol(label);
    else if (pickerTarget === 'editSucursal') setEditSucursalId(pickerValues[pickerItems.indexOf(label)] || '');
    setPickerVisible(false);
  };

  useEffect(() => {
    init();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* ——— FORMULARIO DE REGISTRO ——— */}
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Registrar Perfil</Text>

          <Image source={require('../../assets/images/registros/users.png')} style={styles.cardImage} contentFit="contain" />

          <AppTextField
            
            placeholder="Nombre completo"
            value={nombre}
            onChangeText={setNombre}
          />

          <AppTextField
            
            placeholder="Correo electrónico"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <View style={[styles.input, { borderColor: colors.accent, flexDirection: 'row', alignItems: 'center', paddingRight: 10 }]}>
            <TextInput
              style={{ flex: 1, color: colors.text, fontSize: fuentes.body }}
              placeholder="Contraseña"
              placeholderTextColor={colors.muted}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity accessibilityLabel="Mostrar u ocultar contraseña" onPress={() => setShowPassword(!showPassword)}>
              <MaterialCommunityIcons name={showPassword ? 'eye-off' : 'eye'} size={20} color={colors.text + '99'} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.dropdown, { borderColor: colors.accent }]}
            onPress={() => { setPickerItems(roles); setPickerTitle('Seleccionar rol'); setPickerTarget('rol'); setPickerVisible(true); }}
          >
            <View style={styles.dropdownLeft}>
              <MaterialCommunityIcons name="badge-account" size={20} color={colors.accent} />
              <Text style={[rol ? { color: colors.text } : { color: colors.muted }, { fontSize: fuentes.body }]}>
                {rol || 'Rol'}
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.dropdown, { borderColor: colors.accent }]}
            onPress={() => {
              setPickerItems(sucursales.map(s => s.nombre));
              setPickerValues(sucursales.map(s => s.id));
              setPickerTitle('Seleccionar sucursal');
              setPickerTarget('sucursal');
              setPickerVisible(true);
            }}
          >
            <View style={styles.dropdownLeft}>
              <MaterialCommunityIcons name="store" size={20} color={colors.accent} />
              <Text style={[sucursalId ? { color: colors.text } : { color: colors.muted }, { fontSize: fuentes.body }]}>
                {sucursales.find(s => s.id === sucursalId)?.nombre || 'Sucursal'}
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.accent }]} onPress={handleRegistrar}>
            <MaterialCommunityIcons name="account-plus" size={20} color="#fff" />
            <Text style={styles.primaryBtnText}>Registrar</Text>
          </TouchableOpacity>
        </View>

        {/* ——— TABLA DE PERFILES ——— */}
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth, marginTop: 20 }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Perfiles existentes</Text>

          {cargando ? (
            <SkeletonList count={3} height={72} />
          ) : perfiles.length === 0 ? (
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: fuentes.small }}>
              No hay perfiles registrados aún.
            </Text>
          ) : (
            perfiles.map(p => (
              <View key={p.id} style={[styles.perfilRow, { borderBottomColor: colors.accent + '33' }]}>
                <View style={styles.perfilInfo}>
                  <Text style={[styles.perfilNombre, { color: colors.text }]}>{p.nombre_completo}</Text>
                  <Text style={[styles.perfilDetalle, { color: colors.text + '99' }]}>
                    {p.rol || 'Sin rol'} · {p.sucursal_nombre || 'Sin sucursal'}
                  </Text>
                </View>
                <View style={styles.perfilAcciones}>
                  <TouchableOpacity accessibilityLabel="Editar perfil" style={[styles.accionBtn, { backgroundColor: colors.accent + '22' }]} onPress={() => openEdit(p)}>
                    <MaterialCommunityIcons name="pencil" size={16} color={colors.accent} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityLabel="Eliminar perfil" style={[styles.accionBtn, { backgroundColor: '#e74c3c22' }]} onPress={() => { setDeleteTarget(p); setDeleteConfirmVisible(true); }}>
                    <MaterialCommunityIcons name="delete" size={16} color="#e74c3c" />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* ——— MODAL DE EDICIÓN ——— */}
      <AppModal visible={showEditModal} onRequestClose={() => setShowEditModal(false)} width={isMobile ? width * 0.9 : 450} style={modalStyles.content}>
        <Text style={[modalStyles.title, { color: colors.text }]}>Modificar Perfil</Text>
        <Text style={[modalStyles.subtitle, { color: colors.text + '99' }]}>{editPerfil?.nombre_completo}</Text>

        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Nombre completo</Text>
        <AppTextField
          placeholder="Nombre completo"
          value={editNombre}
          onChangeText={setEditNombre}
        />

        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Rol</Text>
        <TouchableOpacity
          style={[styles.dropdown, { borderColor: colors.accent }]}
          onPress={() => { setPickerItems(roles); setPickerTitle('Seleccionar rol'); setPickerTarget('editRol'); setPickerVisible(true); }}
        >
          <View style={styles.dropdownLeft}>
            <MaterialCommunityIcons name="badge-account" size={20} color={colors.accent} />
            <Text style={[editRol ? { color: colors.text } : { color: colors.muted }, { fontSize: fuentes.body }]}>
              {editRol || 'Rol'}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Sucursal</Text>
        <TouchableOpacity
          style={[styles.dropdown, { borderColor: colors.accent }]}
          onPress={() => {
            setPickerItems(sucursales.map(s => s.nombre));
            setPickerValues(sucursales.map(s => s.id));
            setPickerTitle('Seleccionar sucursal');
            setPickerTarget('editSucursal');
            setPickerVisible(true);
          }}
        >
          <View style={styles.dropdownLeft}>
            <MaterialCommunityIcons name="store" size={20} color={colors.accent} />
            <Text style={[editSucursalId ? { color: colors.text } : { color: colors.muted }, { fontSize: fuentes.body }]}>
              {sucursales.find(s => s.id === editSucursalId)?.nombre || 'Sucursal'}
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
        </TouchableOpacity>

        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setShowEditModal(false)} style={{ flex: 1 }} />
          <PrimaryButton label="Guardar" onPress={handleGuardarEdit} style={{ flex: 1 }} />
        </View>
      </AppModal>

      {/* ——— CONFIRMACIÓN DE ELIMINACIÓN ——— */}
      <AppModal visible={deleteConfirmVisible} onRequestClose={() => setDeleteConfirmVisible(false)} width={isMobile ? width * 0.9 : 400} style={modalStyles.content}>
        <MaterialCommunityIcons name="alert-circle" size={48} color="#e74c3c" />
        <Text style={[modalStyles.title, { color: colors.text, marginTop: 8 }]}>Eliminar perfil</Text>
        <Text style={{ color: colors.text + '99', textAlign: 'center', fontSize: fuentes.small }}>
          ¿Estás seguro de eliminar a {deleteTarget?.nombre_completo}?
        </Text>
        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => { setDeleteConfirmVisible(false); setDeleteTarget(null); }} style={{ flex: 1 }} />
          <PrimaryButton variant="danger" label="Eliminar" onPress={handleEliminar} style={{ flex: 1 }} />
        </View>
      </AppModal>

      {/* ——— PICKER MODAL ——— */}
      <AppModal visible={pickerVisible} onRequestClose={() => setPickerVisible(false)} width={isMobile ? width * 0.8 : 350} style={modalStyles.pickerContent}>
        <Text style={[modalStyles.title, { color: colors.text }]}>{pickerTitle}</Text>
        {pickerItems.map(item => (
          <TouchableOpacity
            key={item}
            style={[modalStyles.pickerItem, { borderBottomColor: colors.accent + '22' }]}
            onPress={() => pickerSelect(item)}
          >
            <Text style={[modalStyles.pickerItemText, { color: colors.text }]}>{item}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={[modalStyles.pickerCancel, { borderTopColor: colors.accent + '22' }]} onPress={() => setPickerVisible(false)}>
          <Text style={[modalStyles.pickerCancelText, { color: colors.accent }]}>Cancelar</Text>
        </TouchableOpacity>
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
    width: 160,
    height: 160,
    borderRadius: 80,
    alignSelf: 'center',
    marginBottom: 4,
    borderWidth: 2,
    borderColor: '#170c79',
  },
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
  dropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  perfilRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 12,
    width: '100%',
  },
  perfilInfo: {
    flex: 1,
  },
  perfilNombre: {
    fontSize: fuentes.bodyLg,
    fontWeight: '600',
  },
  perfilDetalle: {
    fontSize: fuentes.small,
    marginTop: 2,
  },
  perfilAcciones: {
    flexDirection: 'row',
    gap: 8,
  },
  accionBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    width: '100%',
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: fuentes.body,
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
  button: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  buttonAccept: {
    borderWidth: 0,
  },
  buttonText: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
  pickerContent: {
    borderRadius: 16,
    padding: 20,
    maxHeight: '70%',
  },
  pickerItem: {
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
  },
  pickerItemText: {
    fontSize: fuentes.bodyLg,
    fontWeight: '500',
  },
  pickerCancel: {
    paddingVertical: 14,
    alignItems: 'center',
    borderTopWidth: 1,
    marginTop: 8,
  },
  pickerCancelText: {
    fontSize: fuentes.bodyLg,
    fontWeight: '600',
  },
});
