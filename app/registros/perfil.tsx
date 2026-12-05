import AppTextField from '../../components/ui/AppTextField';
import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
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

export default function PerfilScreen() {
  const { width, isMobile, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();

  const [sucursales, setSucursales] = useState<SucursalOption[]>([]);

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rol, setRol] = useState('');
  const [sucursalId, setSucursalId] = useState('');

  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerItems, setPickerItems] = useState<string[]>([]);
  const [pickerValues, setPickerValues] = useState<string[]>([]);
  const [pickerTitle, setPickerTitle] = useState('');
  const [pickerTarget, setPickerTarget] = useState<'rol' | 'sucursal' | null>(null);

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  const cardWidth = isWeb ? 700 : isTablet ? 600 : width * 0.92;
  const titleSize = useTipografia().heading;

  const init = async () => {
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
    setSucursales(sucData || []);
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
  };

  const pickerSelect = (label: string) => {
    if (pickerTarget === 'rol') setRol(label);
    else if (pickerTarget === 'sucursal') setSucursalId(pickerValues[pickerItems.indexOf(label)] || '');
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
            onPress={() => { setPickerItems(roles); setPickerValues([]); setPickerTitle('Seleccionar rol'); setPickerTarget('rol'); setPickerVisible(true); }}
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
      </ScrollView>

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
