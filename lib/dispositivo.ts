import * as Device from 'expo-device';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Navegador de teléfono: "Mobile" aparece en iPhone y Android de teléfono, pero no en tabletas Android.
const UA_TELEFONO = /iPhone|iPod|Android.*Mobile|Mobile.*Android|Windows Phone|Mobi/i;

// true si el dispositivo es un teléfono, sin importar la orientación.
// En app nativa usa el tipo de dispositivo (por diagonal de pantalla); en web usa el user agent del navegador.
// null mientras se consulta. Es una restricción de interfaz, no de seguridad: el user agent puede cambiarse.
export function useEsTelefono(): boolean | null {
  const [telefono, setTelefono] = useState<boolean | null>(null);
  useEffect(() => {
    let activo = true;
    if (Platform.OS === 'web') {
      setTelefono(UA_TELEFONO.test(navigator.userAgent));
    } else {
      Device.getDeviceTypeAsync().then(tipo => {
        if (activo) setTelefono(tipo === Device.DeviceType.PHONE);
      });
    }
    return () => { activo = false; };
  }, []);
  return telefono;
}
