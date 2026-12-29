import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type DimensionValue } from 'react-native';
import { useDespiece } from '../contexts/DespieceContext';
import { useEntradas } from '../contexts/EntradasContext';
import { useTheme } from '../contexts/ThemeContext';
import type { Pendiente } from '../lib/colaDespiece';
import { quitarPendiente, reintentar, useCola } from '../lib/envioDespiece';
import { getPerfil } from '../lib/perfil';
import { fuentes } from '../lib/tipografia';
import AppModal from './ui/AppModal';
import PrimaryButton from './ui/PrimaryButton';

// Despieces finalizados en este dispositivo que aún no están en la base de datos
export default function PendientesDespiece({ width }: { width: DimensionValue }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { userId, registros } = useDespiece();
  const { loteEntradaId, setDespieceCompletado } = useEntradas();
  const cola = useCola();
  const [aDescartar, setADescartar] = useState<Pendiente | null>(null);

  // El administrador puede descartar cualquier pendiente (p. ej. si su cajero no vuelve y bloquea el turno)
  const [esAdmin, setEsAdmin] = useState(false);
  useEffect(() => {
    getPerfil().then(perfil => setEsAdmin(perfil?.rol === 'administrador'));
  }, []);

  if (cola.length === 0) return null;

  async function descartar(p: Pendiente) {
    setADescartar(null);
    await quitarPendiente(p.id);
    // Se había marcado como hecho: se vuelve a habilitar el despiece del lote
    if (p.loteId === loteEntradaId) setDespieceCompletado(false);
  }

  return (
    <ScrollView style={{ width, maxHeight: 280, marginTop: 16 }} contentContainerStyle={{ gap: 10 }}>
      {cola.map(p => {
        const propio = p.usuarioId === userId;
        // Corregir usa la misma lista de captura: no debe pisar cortes de otro lote
        const hayOtraCaptura = registros.length > 0 && loteEntradaId !== p.loteId;
        return (
          <View key={p.id} style={[styles.tarjeta, { backgroundColor: colors.card, borderColor: p.rechazo ? colors.danger : colors.accent }]}>
            <Text style={{ color: colors.text, fontSize: fuentes.body, fontWeight: '600' }}>
              Despiece de {p.consumoKg.toFixed(3)} kg · {new Date(p.finalizadoAt).toLocaleString('es-MX')}
            </Text>
            <Text style={{ color: p.rechazo ? colors.danger : colors.muted, fontSize: fuentes.small }}>
              {!propio ? `Pendiente de ${p.usuarioNombre ?? 'otro usuario'}: debe iniciar sesión aquí para subirlo` : p.rechazo ?? (p.aviso ? `Pendiente de subir. Último error: ${p.aviso}` : 'Pendiente de subir')}
            </Text>
            {(esAdmin || (propio && p.rechazo)) && (
              <View style={styles.botones}>
                {propio && p.rechazo && (
                  <>
                    <PrimaryButton label="Reintentar" onPress={() => reintentar(p.id)} style={styles.boton} />
                    <PrimaryButton label="Corregir" variant="outline" disabled={hayOtraCaptura} onPress={() => router.push({ pathname: '/entradas/despiece', params: { corregir: p.id, lote: p.loteId } })} style={styles.boton} />
                  </>
                )}
                <PrimaryButton label="Descartar" variant="danger" onPress={() => setADescartar(p)} style={styles.boton} />
              </View>
            )}
          </View>
        );
      })}

      <AppModal visible={!!aDescartar} onRequestClose={() => setADescartar(null)} width="90%" style={{ maxWidth: 460 }}>
        <Text style={{ color: colors.text, fontSize: fuentes.bodyLg, fontWeight: 'bold' }}>¿Descartar este despiece?</Text>
        <Text style={{ color: colors.muted, fontSize: fuentes.small }}>No se podrá recuperar. Anota los cortes antes de continuar.</Text>
        <ScrollView style={{ maxHeight: 260 }}>
          {aDescartar?.registros.map(r => (
            <Text key={r.id} style={{ color: colors.text, fontSize: fuentes.body }}>{r.corte}: {r.pesoReal.toFixed(3)} kg</Text>
          ))}
        </ScrollView>
        <PrimaryButton label="Descartar" variant="danger" onPress={() => aDescartar && descartar(aDescartar)} />
        <PrimaryButton label="Cancelar" variant="outline" onPress={() => setADescartar(null)} />
      </AppModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tarjeta: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  botones: { flexDirection: 'row', gap: 8 },
  boton: { flex: 1, paddingHorizontal: 4 },
});
