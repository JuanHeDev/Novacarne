import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { cargarEstado, guardarEstado } from '../lib/persistencia';

export interface ThemeColors {
  background: string;
  card: string;
  text: string;
  accent: string;
  accentLight: string;
  muted: string;      // texto secundario, placeholders, estados vacíos
  disabled: string;   // controles bloqueados
  border: string;     // bordes suaves, track de switches apagados
  onAccent: string;   // texto/íconos sobre el color de acento
  success: string;
  danger: string;
}

interface ThemeContextType {
  isDark: boolean;
  setIsDark: (value: boolean) => void;
  toggleTheme: () => void;
  colors: ThemeColors;
}

const CLAVE_TEMA = 'tema_oscuro';

const lightColors: ThemeColors = {
  background: '#efe3ca',
  card: '#ffffff',
  text: '#170c79',
  accent: '#170c79',
  accentLight: '#56b6c6',
  muted: '#666666',
  disabled: '#aaaaaa',
  border: '#cccccc',
  onAccent: '#ffffff',
  success: '#27ae60',
  danger: '#e74c3c',
};

const darkColors: ThemeColors = {
  background: '#2c3947',
  card: '#3d4f66',
  text: '#e8edf2',
  accent: '#c2a56d',
  accentLight: '#547a95',
  muted: '#bcc7d2',
  disabled: '#6b7b8c',
  border: '#5a6b7e',
  onAccent: '#ffffff',
  success: '#2ecc71',
  danger: '#e74c3c',
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [isDark, setIsDark] = useState(false);

  // Carga la preferencia guardada; mientras tanto se usa el tema claro.
  useEffect(() => {
    cargarEstado<boolean>(CLAVE_TEMA).then(valor => {
      if (typeof valor === 'boolean') setIsDark(valor);
    });
  }, []);

  const toggleTheme = () => {
    const siguiente = !isDark;
    setIsDark(siguiente);
    guardarEstado(CLAVE_TEMA, siguiente);
  };

  const colors = isDark ? darkColors : lightColors;

  return (
    <ThemeContext.Provider value={{ isDark, setIsDark, toggleTheme, colors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
