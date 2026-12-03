import { useBreakpoint } from '../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../contexts/ThemeContext';
import { supabase } from '../lib/supabase';
import AlertModal from '../components/AlertModal';
import { fuentes } from '../lib/tipografia';

export default function Login() {
  const router = useRouter();
  const { width, isTablet, isWeb } = useBreakpoint();
  const { isDark, toggleTheme, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');


  const cardWidth = isWeb ? 400 : isTablet ? 380 : width * 0.85;
  const cardPadding = isWeb ? 32 : isTablet ? 28 : 24;
  const logoSize = isWeb ? 130 : isTablet ? 110 : 90;

  function showAlert(title: string, message: string) {
    setAlertTitle(title);
    setAlertMessage(message);
    setAlertVisible(true);
  }

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      showAlert('Campos vacíos', 'Por favor ingresa correo y contraseña');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      showAlert('Error', 'Correo o contraseña incorrectos');
      setLoading(false);
      return;
    }
    router.replace('/');
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <TouchableOpacity accessibilityLabel="Cambiar tema"
        style={[styles.themeButton, { backgroundColor: colors.accent, top: insets.top ? insets.top + 8 : 50 }]}
        onPress={toggleTheme}
      >
        <MaterialCommunityIcons
          name={isDark ? 'weather-night' : 'white-balance-sunny'}
          size={24}
          color="#fff"
        />
      </TouchableOpacity>

      <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth, padding: cardPadding }]}>
        <Image
          source={require('../assets/images/logo/NOVACARNE.png')}
          style={[styles.logo, { width: logoSize, height: logoSize, borderRadius: logoSize * 0.22 }]}
          contentFit="contain"
        />

        <Text style={[styles.title, { color: colors.text }]}>Iniciar sesión</Text>
        <Text style={[styles.subtitle, { color: colors.text + '99' }]}>Ingresa tus credenciales</Text>

        <View style={[styles.inputContainer, { borderColor: colors.accent }]}>
          <MaterialCommunityIcons name="email" size={20} color={colors.text + '99'} />
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder="Correo electrónico"
            placeholderTextColor={colors.text + '66'}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
        </View>

        <View style={[styles.inputContainer, { borderColor: colors.accent }]}>
          <MaterialCommunityIcons name="lock" size={20} color={colors.text + '99'} />
          <TextInput
            style={[styles.input, { color: colors.text }]}
            placeholder="Contraseña"
            placeholderTextColor={colors.text + '66'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
          />
          <TouchableOpacity accessibilityLabel="Mostrar u ocultar contraseña" onPress={() => setShowPassword(!showPassword)} style={styles.eyeIcon}>
            <MaterialCommunityIcons
              name={showPassword ? 'eye-off' : 'eye'}
              size={20}
              color={colors.text + '99'}
            />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.loginButton, { backgroundColor: colors.accent, opacity: loading ? 0.7 : 1 }]}
          onPress={handleLogin}
          disabled={loading}
        >
          {loading ? (
            <MaterialCommunityIcons name="loading" size={20} color={isDark ? colors.background : colors.card} />
          ) : (
            <MaterialCommunityIcons name="login" size={20} color={isDark ? colors.background : colors.card} />
          )}
          <Text style={[styles.loginButtonText, { color: isDark ? colors.background : colors.card }]}>
            {loading ? 'Ingresando...' : 'Entrar'}
          </Text>
        </TouchableOpacity>
      </View>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  themeButton: {
    position: 'absolute',
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  card: {
    borderRadius: 20,
    alignItems: 'center',
    elevation: 4,
    boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2)',
  },
  logo: {
    borderWidth: 3,
    borderColor: '#170c79',
    marginBottom: 24,
  },
  title: {
    fontSize: fuentes.display,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: fuentes.small,
    marginBottom: 28,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: fuentes.bodyLg,
  },
  eyeIcon: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginButton: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  loginButtonText: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
});
