import { useBreakpoint } from './useBreakpoint';

// Títulos que crecen con el breakpoint: móvil = base, tablet +4, web +8.
export function useTipografia() {
  const { isTablet, isWeb } = useBreakpoint();
  const extra = isWeb ? 8 : isTablet ? 4 : 0;
  return {
    display: 24 + extra,
    title: 20 + extra,
    heading: 18 + extra,
  };
}
