import { useEffect, useRef } from 'react';
import { Animated, StyleProp, ViewStyle } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';

// Bloque que pulsa mientras carga; ocupa el lugar del contenido final.
export function SkeletonBlock({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[{ height, width: '100%', borderRadius: 12, backgroundColor: colors.border, opacity }, style]}
    />
  );
}

// Lista de tarjetas esqueleto; reemplaza al spinner en pantallas que cargan una lista.
export function SkeletonList({ count = 3, height = 72 }: { count?: number; height?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonBlock key={i} height={height} style={{ marginBottom: 12 }} />
      ))}
    </>
  );
}
