import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import { AppState, Platform } from 'react-native'
import 'react-native-url-polyfill/auto'
import { getDispositivoId } from './dispositivoId'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!

// Web: sessionStorage es por pestaña, así cada pestaña puede tener su propio perfil.
// (localStorage, el default de supabase en web, compartiría la sesión entre pestañas.)
// El render estático (SSR en Node) no tiene window: ahí no hay sesión que leer ni guardar.
const storageSesionWeb = {
  getItem: (clave: string) => (typeof window === 'undefined' ? null : window.sessionStorage.getItem(clave)),
  setItem: (clave: string, valor: string) => {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(clave, valor);
  },
  removeItem: (clave: string) => {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(clave);
  },
};

// supabase-js usa storageKey también como canal de BroadcastChannel y como lock entre pestañas:
// una clave por pestaña evita que el login de una pestaña cambie la sesión de otra.
function claveSesionWeb(): string {
  if (typeof window === 'undefined') return 'sb-novacarne-auth';
  let id = window.sessionStorage.getItem('novacarne-tab-id');
  if (!id) {
    id = Math.random().toString(36).slice(2);
    window.sessionStorage.setItem('novacarne-tab-id', id);
  }
  return `sb-novacarne-auth-${id}`;
}

// Cada petición lleva el identificador del dispositivo (ver supabase/migrations: fn_dispositivo_autorizado)
const fetchConDispositivo: typeof fetch = async (url, init) => {
  const headers = new Headers(init?.headers)
  headers.set('x-dispositivo-id', await getDispositivoId())
  return fetch(url, { ...init, headers })
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  global: { fetch: fetchConDispositivo },
  auth: {
    storage: Platform.OS === 'web' ? storageSesionWeb : AsyncStorage,
    ...(Platform.OS === 'web' ? { storageKey: claveSesionWeb() } : {}),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh()
    } else {
      supabase.auth.stopAutoRefresh()
    }
  })
}