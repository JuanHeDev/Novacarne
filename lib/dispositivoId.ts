import AsyncStorage from '@react-native-async-storage/async-storage';

// Identificador persistente de este dispositivo (app nativa o navegador). Se envía en cada petición
// a Supabase como header x-dispositivo-id; el servidor solo acepta dispositivos registrados por un administrador.
const CLAVE = 'novacarne-dispositivo-id';

let cache: Promise<string> | null = null;

const generarId = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

export function getDispositivoId(): Promise<string> {
  if (!cache) {
    cache = (async () => {
      const guardado = await AsyncStorage.getItem(CLAVE);
      if (guardado) return guardado;
      const id = generarId();
      await AsyncStorage.setItem(CLAVE, id);
      return id;
    })();
  }
  return cache;
}
