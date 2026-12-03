import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import Header from '../../components/Header';
import { fuentes } from '../../lib/tipografia';
import { useTipografia } from '../../hooks/useTipografia';

export default function Registros() {
  const router = useRouter();
  const { width, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();


  const cardWidth = isWeb ? 500 : isTablet ? 450 : width * 0.9;
  const buttonIconSize = isWeb ? 48 : isTablet ? 40 : 36;
  const titleSize = useTipografia().title;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Header showBack />

      <View style={styles.centerWrapper}>
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Registros</Text>
          <TouchableOpacity style={[styles.optionButton, { borderColor: colors.accent }]} onPress={() => router.push('/registros/perfil')}>
            <MaterialCommunityIcons name="account-circle" size={buttonIconSize} color={colors.accent} />
            <Text style={[styles.optionText, { color: colors.text }]}>Perfil</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionButton, { borderColor: colors.accent }]} onPress={() => router.push('/registros/sucursal')}>
            <MaterialCommunityIcons name="store" size={buttonIconSize} color={colors.accent} />
            <Text style={[styles.optionText, { color: colors.text }]}>Sucursal</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionButton, { borderColor: colors.accent }]} onPress={() => router.push('/registros/producto')}>
            <MaterialCommunityIcons name="package-variant" size={buttonIconSize} color={colors.accent} />
            <Text style={[styles.optionText, { color: colors.text }]}>Producto</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionButton, { borderColor: colors.accent }]} onPress={() => router.push('/registros/proveedor')}>
            <MaterialCommunityIcons name="truck-delivery" size={buttonIconSize} color={colors.accent} />
            <Text style={[styles.optionText, { color: colors.text }]}>Proveedor</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.optionButton, { borderColor: colors.accent }]} onPress={() => router.push('/registros/lote-preliminar')}>
            <MaterialCommunityIcons name="pig" size={buttonIconSize} color={colors.accent} />
            <Text style={[styles.optionText, { color: colors.text }]}>Lote Preliminar</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    alignSelf: 'center',
    gap: 20,
  },
  cardTitle: {
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    paddingVertical: 18,
    paddingHorizontal: 24,
    borderRadius: 14,
    borderWidth: 2,
    gap: 16,
  },
  optionText: {
    fontSize: fuentes.heading,
    fontWeight: '600',
  },
});
