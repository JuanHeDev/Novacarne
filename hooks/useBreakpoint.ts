import { useWindowDimensions } from 'react-native';

// Breakpoints compartidos: móvil < 768px, tablet 768–1023px, web/escritorio >= 1024px.
export function useBreakpoint() {
  const { width } = useWindowDimensions();
  return {
    width,
    isMobile: width < 768,
    isTablet: width >= 768 && width < 1024,
    isWeb: width >= 1024,
  };
}
