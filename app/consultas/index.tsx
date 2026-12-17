import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import Header from '../../components/Header';
import { getPerfil } from '../../lib/perfil';
import { useTipografia } from '../../hooks/useTipografia';

const GAP = 12;

export default function Consultas() {
  const router = useRouter();
  const { width, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();
  const [esAdmin, setEsAdmin] = useState(false);

  useEffect(() => {
    let activo = true;
    getPerfil().then(perfil => {
      if (activo) setEsAdmin(perfil?.rol === 'administrador');
    });
    return () => { activo = false; };
  }, []);

  const cardWidth = isWeb ? 500 : isTablet ? 450 : width * 0.9;
  const tileSize = (cardWidth - 48 - GAP) / 2; // card con padding 24 a cada lado
  const iconSize = isWeb ? 48 : isTablet ? 40 : 36;
  const titleSize = useTipografia().title;

  const opciones: { nombre: string; icono: string; ruta: string; visible: boolean }[] = [
    { nombre: 'Productos', icono: 'package-variant', ruta: '/consultas/producto', visible: true },
    { nombre: 'Lotes', icono: 'pig', ruta: '/consultas/lotes', visible: true },
    { nombre: 'Inventario', icono: 'warehouse', ruta: '/consultas/inventario', visible: true },
    { nombre: 'Perfiles', icono: 'account-group', ruta: '/consultas/perfiles', visible: esAdmin },
    { nombre: 'Sucursales', icono: 'store', ruta: '/consultas/sucursales', visible: esAdmin },
    { nombre: 'Dispositivos', icono: 'tablet', ruta: '/consultas/dispositivos', visible: esAdmin },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Header showBack />

      <View style={styles.centerWrapper}>
        <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth }]}>
          <Text style={[styles.cardTitle, { color: colors.text, fontSize: titleSize }]}>Consultas</Text>

          <View style={styles.grid}>
            {opciones.filter(o => o.visible).map(o => (
              <TouchableOpacity
                key={o.nombre}
                accessibilityLabel={o.nombre}
                onPress={() => router.push(o.ruta as never)}
                activeOpacity={0.7}
                style={[styles.tile, { width: tileSize, height: tileSize, borderColor: colors.accent, backgroundColor: colors.accent + '10' }]}
              >
                <MaterialCommunityIcons name={o.icono as never} size={iconSize} color={colors.accent} />
                <Text style={[styles.optionText, { color: colors.text }]}>{o.nombre}</Text>
              </TouchableOpacity>
            ))}
          </View>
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
    padding: 24,
    alignItems: 'center',
    alignSelf: 'center',
    gap: 20,
  },
  cardTitle: {
    fontWeight: 'bold',
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    justifyContent: 'center',
  },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 2,
    padding: 8,
  },
  optionText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
