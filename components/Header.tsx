import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useTheme } from '../contexts/ThemeContext';
import AlertModal from './AlertModal';
import MiPerfilModal from './perfil/MiPerfilModal';
import { supabase } from '../lib/supabase';
import { getPerfil } from '../lib/perfil';
import { fuentes } from '../lib/tipografia';

interface HeaderProps {
  showBack?: boolean;
  onBackPress?: () => void;
}

export default function Header({ showBack, onBackPress }: HeaderProps) {
  const router = useRouter();
  const { isDark, toggleTheme, colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Sin inset (web) se mantiene el valor original de 50px.
  const topPad = insets.top ? insets.top + 8 : 50;
  const [showMenu, setShowMenu] = useState(false);
  const [userName, setUserName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [showMiPerfil, setShowMiPerfil] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  useEffect(() => {
    getPerfil().then(perfil => {
      if (perfil) {
        setUserName(perfil.nombre_completo);
        setAvatarUrl(perfil.avatar_url);
      }
    });
  }, []);

  return (
    <View style={[showBack ? [styles.header, { paddingTop: topPad }] : [styles.headerAbsolute, { top: topPad }]]}>
      {showBack && (
        <TouchableOpacity accessibilityLabel="Volver atrás"
          onPress={onBackPress || (() => router.back())}
          style={[styles.backButton, { backgroundColor: colors.accent }]}
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color="#fff" />
        </TouchableOpacity>
      )}
      <View style={[styles.headerRight, !showBack && { marginLeft: 'auto' }]}>
        {showBack && (
          <TouchableOpacity accessibilityLabel="Ir al inicio" style={[styles.iconButton, { backgroundColor: colors.accent }]} onPress={() => router.replace('/')}>
            <MaterialCommunityIcons name="home" size={24} color="#fff" />
          </TouchableOpacity>
        )}
        <TouchableOpacity accessibilityLabel="Cambiar tema" style={[styles.iconButton, { backgroundColor: colors.accent }]} onPress={toggleTheme}>
          <MaterialCommunityIcons name={isDark ? 'weather-night' : 'white-balance-sunny'} size={24} color="#fff" />
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel="Abrir menú de usuario" style={[styles.iconButton, { backgroundColor: colors.accent }]} onPress={() => setShowMenu(!showMenu)}>
          <MaterialCommunityIcons name="account" size={24} color="#fff" />
        </TouchableOpacity>
        {showMenu && (
          <View style={[styles.menu, { backgroundColor: colors.card }]}>
            <View style={styles.profileSection}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarMenu} contentFit="cover" />
              ) : (
                <MaterialCommunityIcons name="account-circle" size={32} color={colors.accent} />
              )}
              <Text style={[styles.profileEmail, { color: colors.text }]}>{userName}</Text>
            </View>
            <View style={[styles.menuDivider, { backgroundColor: colors.text + '22' }]} />
            <TouchableOpacity style={styles.menuItem} onPress={() => { setShowMenu(false); setShowMiPerfil(true); }}>
              <MaterialCommunityIcons name="account-edit" size={20} color={colors.text} />
              <Text style={[styles.menuItemText, { color: colors.text }]}>Mi perfil</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuItem} onPress={async () => {
              setShowMenu(false);
              const { error } = await supabase.auth.signOut();
              if (error) { setAlertTitle('Error'); setAlertMessage(error.message); setAlertVisible(true); return; }
              router.replace('/login');
            }}>
              <MaterialCommunityIcons name="logout" size={20} color={colors.text} />
              <Text style={[styles.menuItemText, { color: colors.text }]}>Cerrar sesión</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
      <MiPerfilModal
        visible={showMiPerfil}
        nombreActual={userName}
        avatarActual={avatarUrl}
        onClose={() => setShowMiPerfil(false)}
        onGuardado={(nombre, avatar) => {
          setUserName(nombre);
          setAvatarUrl(avatar);
        }}
      />
      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  headerAbsolute: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 10,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 16,
    position: 'relative',
    zIndex: 10,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    position: 'relative',
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menu: {
    position: 'absolute',
    top: 50,
    right: 0,
    borderRadius: 8,
    padding: 8,
    minWidth: 150,
    elevation: 4,
    zIndex: 1000,
  },
  profileSection: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 10,
  },
  avatarMenu: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  profileEmail: {
    fontSize: fuentes.small,
    fontWeight: '500',
    flexShrink: 1,
  },
  menuDivider: {
    height: 1,
    marginHorizontal: 12,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
  },
  menuItemText: {
    marginLeft: 8,
    fontSize: fuentes.small,
  },
});
