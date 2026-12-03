// Escala tipográfica del proyecto. Usar estos tokens en lugar de tamaños sueltos.
// Los títulos que deben crecer en tablet/web están en hooks/useTipografia.ts.
export const fuentes = {
  display: 24, // cabeceras de página, saludo, cifras destacadas
  title: 20,   // títulos de sección grandes, títulos de modal
  heading: 18, // títulos de tarjeta y de bloque
  bodyLg: 16,  // texto destacado, botones principales
  body: 15,    // texto por defecto, inputs, opciones de selector
  small: 14,   // texto secundario, estados vacíos
  caption: 12, // detalles, metadatos, etiquetas pequeñas
} as const;
