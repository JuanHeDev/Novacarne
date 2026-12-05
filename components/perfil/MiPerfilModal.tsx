import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AlertModal from '../AlertModal';
import AppModal from '../ui/AppModal';
import AppTextField from '../ui/AppTextField';
import PrimaryButton from '../ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { useTheme } from '../../contexts/ThemeContext';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';

interface MiPerfilModalProps {
  visible: boolean;
  nombreActual: string;
  avatarActual: string | null;
  onClose: () => void;
  onGuardado: (nombre: string, avatarUrl: string | null) => void;
}

/**
 * Edición del propio perfil: foto, nombre y contraseña.
 * El nombre y la foto pasan por la función SQL actualizar_mi_perfil (no se puede
 * cambiar rol, sucursal ni estado). La contraseña actual se verifica antes de cambiarla.
 */
export default function MiPerfilModal({ visible, nombreActual, avatarActual, onClose, onGuardado }: MiPerfilModalProps) {
  const { width, isMobile } = useBreakpoint();
  const { colors } = useTheme();

  const [nombre, setNombre] = useState(nombreActual);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(avatarActual);
  const [subiendo, setSubiendo] = useState(false);

  const [mostrarPass, setMostrarPass] = useState(false);
  const [passActual, setPassActual] = useState('');
  const [passNueva, setPassNueva] = useState('');
  const [passConfirmacion, setPassConfirmacion] = useState('');
  const [cambiandoPass, setCambiandoPass] = useState(false);

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  // Reinicia los campos cada vez que se abre con datos actuales.
  const [ultimoVisible, setUltimoVisible] = useState(false);
  if (visible !== ultimoVisible) {
    setUltimoVisible(visible);
    if (visible) {
      setNombre(nombreActual);
      setAvatarUrl(avatarActual);
      setMostrarPass(false);
      setPassActual('');
      setPassNueva('');
      setPassConfirmacion('');
    }
  }

  const mostrar = (titulo: string, mensaje: string, error = false) => {
    Haptics.notificationAsync(error ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
    setAlertTitle(titulo);
    setAlertMessage(mensaje);
    setAlertVisible(true);
  };

  const guardarNombre = async () => {
    if (!nombre.trim()) return mostrar('Nombre vacío', 'El nombre no puede quedar vacío.', true);

    const { error } = await supabase.rpc('actualizar_mi_perfil', { p_nombre: nombre.trim(), p_avatar_url: null });
    if (error) return mostrar('Error al guardar', error.message, true);

    onGuardado(nombre.trim(), avatarUrl);
    mostrar('Datos guardados', 'Tu nombre se actualizó correctamente.');
  };

  const cambiarFoto = async () => {
    const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permiso.granted) return mostrar('Permiso denegado', 'Necesitamos acceso a tus fotos para cambiar la imagen.', true);

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (res.canceled || !res.assets[0]) return;

    setSubiendo(true);
    try {
      const { data: sesion } = await supabase.auth.getSession();
      const uid = sesion.session?.user.id;
      if (!uid) throw new Error('Debes iniciar sesión para cambiar la foto.');

      const bytes = await (await fetch(res.assets[0].uri)).arrayBuffer();
      const path = `${uid}/avatar.jpg`;
      const { error: subidaError } = await supabase.storage
        .from('avatares')
        .upload(path, bytes, { upsert: true, contentType: 'image/jpeg' });
      if (subidaError) throw subidaError;

      // Se añade un parámetro de versión para que la imagen nueva reemplace la caché.
      const { data: publica } = supabase.storage.from('avatares').getPublicUrl(path);
      const nuevaUrl = `${publica.publicUrl}?v=${Date.now()}`;

      const { error: perfilError } = await supabase.rpc('actualizar_mi_perfil', { p_nombre: nombre.trim() || nombreActual, p_avatar_url: nuevaUrl });
      if (perfilError) throw perfilError;

      setAvatarUrl(nuevaUrl);
      onGuardado(nombre.trim() || nombreActual, nuevaUrl);
      mostrar('Foto actualizada', 'Tu foto de perfil se cambió correctamente.');
    } catch (e) {
      mostrar('Error al subir la foto', e instanceof Error ? e.message : 'Error desconocido', true);
    } finally {
      setSubiendo(false);
    }
  };

  const cambiarContrasena = async () => {
    if (!passActual || !passNueva || !passConfirmacion) return mostrar('Campos incompletos', 'Completa los tres campos de contraseña.', true);
    if (passNueva !== passConfirmacion) return mostrar('No coinciden', 'La nueva contraseña y su confirmación no son iguales.', true);
    if (passNueva.length < 6) return mostrar('Contraseña corta', 'La nueva contraseña debe tener al menos 6 caracteres.', true);

    setCambiandoPass(true);
    const { data: sesion } = await supabase.auth.getSession();
    const email = sesion.session?.user.email;

    // Verifica la contraseña actual antes de permitir el cambio.
    const { error: verificacionError } = email
      ? await supabase.auth.signInWithPassword({ email, password: passActual })
      : { error: { message: 'No se pudo verificar tu sesión.' } };
    if (verificacionError) {
      setCambiandoPass(false);
      return mostrar('Contraseña actual incorrecta', 'Revisa tu contraseña actual e inténtalo de nuevo.', true);
    }

    const { error } = await supabase.auth.updateUser({ password: passNueva });
    setCambiandoPass(false);
    if (error) return mostrar('Error al cambiar la contraseña', error.message, true);

    setPassActual('');
    setPassNueva('');
    setPassConfirmacion('');
    setMostrarPass(false);
    mostrar('Contraseña actualizada', 'Tu contraseña se cambió correctamente.');
  };

  return (
    <>
      <AppModal visible={visible} onRequestClose={onClose} width={isMobile ? width * 0.9 : 460} style={styles.content}>
        <TouchableOpacity accessibilityLabel="Cerrar" onPress={onClose} style={[styles.cerrar, { backgroundColor: colors.accent }]}>
          <MaterialCommunityIcons name="close" size={20} color="#fff" />
        </TouchableOpacity>

        <Text style={[styles.title, { color: colors.text }]}>Mi perfil</Text>

        <TouchableOpacity accessibilityLabel="Cambiar foto de perfil" onPress={cambiarFoto} disabled={subiendo} style={styles.avatarWrap}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={[styles.avatar, { borderColor: colors.accent }]} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.avatarVacio, { borderColor: colors.accent, backgroundColor: colors.accent + '22' }]}>
              <MaterialCommunityIcons name="account" size={56} color={colors.accent} />
            </View>
          )}
          <View style={[styles.camara, { backgroundColor: colors.accent }]}>
            {subiendo ? <ActivityIndicator size="small" color="#fff" /> : <MaterialCommunityIcons name="camera" size={16} color="#fff" />}
          </View>
        </TouchableOpacity>
        <Text style={[styles.hint, { color: colors.muted }]}>Toca la foto para cambiarla</Text>

        <Text style={[styles.label, { color: colors.text }]}>Nombre completo</Text>
        <AppTextField placeholder="Nombre completo" value={nombre} onChangeText={setNombre} />
        <PrimaryButton label="Guardar nombre" onPress={guardarNombre} />

        <View style={[styles.divider, { backgroundColor: colors.text + '22' }]} />

        <TouchableOpacity
          accessibilityLabel={mostrarPass ? 'Ocultar cambio de contraseña' : 'Mostrar cambio de contraseña'}
          onPress={() => setMostrarPass(!mostrarPass)}
          style={[styles.toggle, { borderColor: colors.accent }]}
        >
          <MaterialCommunityIcons name="key-variant" size={18} color={colors.accent} />
          <Text style={[styles.toggleText, { color: colors.accent }]}>Cambiar contraseña</Text>
          <MaterialCommunityIcons name={mostrarPass ? 'chevron-up' : 'chevron-down'} size={20} color={colors.accent} />
        </TouchableOpacity>

        {mostrarPass && (
          <View style={styles.passSection}>
            <CampoPassword placeholder="Contraseña actual" value={passActual} onChangeText={setPassActual} />
            <CampoPassword placeholder="Nueva contraseña" value={passNueva} onChangeText={setPassNueva} />
            <CampoPassword placeholder="Confirmar nueva contraseña" value={passConfirmacion} onChangeText={setPassConfirmacion} />
            <PrimaryButton label={cambiandoPass ? 'Cambiando...' : 'Guardar contraseña'} onPress={cambiarContrasena} disabled={cambiandoPass} />
          </View>
        )}
      </AppModal>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </>
  );
}

// Campo de contraseña con botón de ojo para mostrar u ocultar el texto.
function CampoPassword({ placeholder, value, onChangeText }: { placeholder: string; value: string; onChangeText: (t: string) => void }) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <View style={[styles.passWrap, { borderColor: colors.accent }]}>
      <TextInput
        style={[styles.passInput, { color: colors.text }]}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={!visible}
        autoCapitalize="none"
      />
      <TouchableOpacity accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} onPress={() => setVisible(!visible)} hitSlop={8}>
        <MaterialCommunityIcons name={visible ? 'eye-off' : 'eye'} size={20} color={colors.text + '99'} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { borderRadius: 20, padding: 24, gap: 10, alignItems: 'stretch', maxHeight: '90%' },
  cerrar: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
    elevation: 3,
  },
  title: { fontSize: fuentes.heading, fontWeight: 'bold', textAlign: 'center', paddingHorizontal: 40 },
  avatarWrap: { alignSelf: 'center', marginVertical: 4 },
  avatar: { width: 112, height: 112, borderRadius: 56, borderWidth: 2 },
  avatarVacio: { alignItems: 'center', justifyContent: 'center' },
  camara: { position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: fuentes.caption, textAlign: 'center' },
  label: { fontSize: fuentes.small, fontWeight: '600' },
  divider: { height: 1, marginVertical: 8 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 12,
  },
  toggleText: { flex: 1, fontSize: fuentes.body, fontWeight: '600' },
  passSection: { gap: 10, marginTop: 4 },
  passWrap: {
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  passInput: { flex: 1, fontSize: fuentes.body },
});
