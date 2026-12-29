import AlertModal from '../../components/AlertModal';
import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import AppTextField from '../../components/ui/AppTextField';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, StatusBar, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import Header from '../../components/Header';
import PendientesDespiece from '../../components/PendientesDespiece';
import { useCanal } from '../../contexts/CanalContext';
import { useDespiece } from '../../contexts/DespieceContext';
import { useEntradas } from '../../contexts/EntradasContext';
import { useTheme } from '../../contexts/ThemeContext';
import { kgEnCola } from '../../lib/colaDespiece';
import { leerCola } from '../../lib/envioDespiece';
import { getPerfil } from '../../lib/perfil';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';

export default function Entradas() {
  const router = useRouter();
  const { width, isMobile, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();
  const { resetRegistros: resetDespieceRegistros } = useDespiece();
  const { resetRegistros: resetCanalRegistros } = useCanal();
  const {
    nuevoLoteActivo, canalCompletado, despieceHabilitado, despieceCompletado, despieceConDatos, loteEntradaId,
    setDespieceCompletado, setNuevoLoteActivo, setCantidadCanales, setPersonasCarga, setLoteEntradaId, completarCanal,
    finalizarLote,
  } = useEntradas();

  // Si la sucursal ya tiene un lote de canales sin despiece terminado (lo capturó otro perfil),
  // se habilita el despiece directamente.
  useEffect(() => {
    let activo = true;
    (async () => {
      const perfil = await getPerfil();
      // El administrador no opera entradas; solo entra a la pantalla de despiece para ajustes
      if (perfil?.rol === 'administrador') { router.replace('/'); return; }
      if (!perfil?.sucursal_id) return;
      // Lote guardado en la sesión con captura ya cerrada: se libera para poder iniciar un lote nuevo
      if (loteEntradaId) {
        const { data: guardado } = await supabase.from('lotes_entrada').select('captura_cerrada').eq('id', loteEntradaId).single();
        if (activo && guardado?.captura_cerrada) {
          finalizarLote();
          resetDespieceRegistros();
          resetCanalRegistros();
        } else if (despieceCompletado && !(await leerCola()).some(p => p.loteId === loteEntradaId)) {
          // Un pendiente descartado (quizá por el administrador) deja kg sin despiezar: se vuelve a habilitar
          const [{ data: lote }, { data: procesos }] = await Promise.all([
            supabase.from('lotes_entrada').select('pesos_canales').eq('id', loteEntradaId).single(),
            supabase.from('procesos_despiece').select('peso_padre_kg').eq('lote_id', loteEntradaId).eq('estado', 'finalizado'),
          ]);
          if (!activo || !lote || !procesos) return;
          const totalKg = ((lote.pesos_canales as { peso: number }[] | null) ?? []).reduce((s, p) => s + (p.peso || 0), 0);
          if (procesos.reduce((s, p) => s + Number(p.peso_padre_kg), 0) < totalKg - 0.001) setDespieceCompletado(false);
        }
        return;
      }
      // shortcut: solo revisa los últimos 50 lotes de la sucursal; sube el límite si hay pendientes más antiguos
      const { data: lotes } = await supabase
        .from('lotes_entrada')
        .select('id, pesos_canales, captura_cerrada')
        .eq('sucursal_id', perfil.sucursal_id)
        .order('fecha_recepcion', { ascending: false })
        .limit(50);
      if (!lotes?.length) return;
      // Pendiente = aún quedan kg de canal por despiezar
      const { data: procesos } = await supabase
        .from('procesos_despiece')
        .select('lote_id, peso_padre_kg')
        .in('lote_id', lotes.map(l => l.id))
        .eq('estado', 'finalizado');
      const usadosKg = new Map<string, number>();
      (procesos ?? []).forEach(p => usadosKg.set(p.lote_id, (usadosKg.get(p.lote_id) ?? 0) + Number(p.peso_padre_kg)));
      // Lo pendiente de subir en este dispositivo también cuenta como consumido
      const cola = await leerCola();
      const pendiente = lotes.find(l => {
        if (l.captura_cerrada) return false;
        const totalKg = ((l.pesos_canales as { peso: number }[] | null) ?? []).reduce((s, p) => s + (p.peso || 0), 0);
        return totalKg > 0 && (usadosKg.get(l.id) ?? 0) + kgEnCola(cola, l.id) < totalKg - 0.001;
      });
      if (activo && pendiente) {
        setLoteEntradaId(pendiente.id);
        setNuevoLoteActivo(true);
        completarCanal();
      }
    })();
    return () => { activo = false; };
  }, []);

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [cantidadInput, setCantidadInput] = useState('');
  const [cargaPorPersona, setCargaPorPersona] = useState(false);
  const [persona1Nombre, setPersona1Nombre] = useState('');
  const [persona1Peso, setPersona1Peso] = useState('');
  const [persona2Nombre, setPersona2Nombre] = useState('');
  const [persona2Peso, setPersona2Peso] = useState('');


  const cardWidth = isWeb ? 500 : isTablet ? 450 : width * 0.9;
  const cardPadding = isWeb ? 32 : isTablet ? 28 : 24;

  const handleNuevoLote = () => {
    setNuevoLoteActivo(true);
  };

  const handleCanal = () => {
    setCantidadInput('');
    setCargaPorPersona(false);
    setPersona1Nombre('');
    setPersona1Peso('');
    setPersona2Nombre('');
    setPersona2Peso('');
    setShowConfigModal(true);
  };

  // Canales que aún caben en un lote preliminar de hoy (o de ayer si no hay); null si no hay preliminar
  const canalesDisponibles = async (): Promise<number | null> => {
    for (let dias = 0; dias <= 1; dias++) {
      const inicio = new Date();
      inicio.setHours(0, 0, 0, 0);
      inicio.setDate(inicio.getDate() - dias);
      const fin = new Date(inicio);
      fin.setDate(fin.getDate() + 1);
      const { data: pres } = await supabase
        .from('preliminar_lote')
        .select('id, cantidad_cerdo_en_pie')
        .is('deleted_at', null)
        .gte('fecha_compra', inicio.toISOString())
        .lt('fecha_compra', fin.toISOString());
      if (pres && pres.length > 0) {
        const { data: capturas } = await supabase
          .from('lotes_entrada')
          .select('preliminar_lote_id, cantidad_canales')
          .in('preliminar_lote_id', pres.map(p => p.id));
        return Math.max(...pres.map(p => {
          const capturados = (capturas ?? [])
            .filter(c => c.preliminar_lote_id === p.id)
            .reduce((s, c) => s + (c.cantidad_canales ?? 0), 0);
          return p.cantidad_cerdo_en_pie * 2 - capturados;
        }));
      }
    }
    return null;
  };

  const handleConfirmarConfig = async () => {
    const cantidad = parseInt(cantidadInput, 10);
    if (!cantidadInput.trim() || isNaN(cantidad) || cantidad <= 0) return;
    const disponibles = await canalesDisponibles();
    if (disponibles === null || cantidad > disponibles) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTipo('error');
      setAlertTitle('Cantidad no válida');
      setAlertMessage(disponibles === null
        ? 'No hay lote preliminar registrado hoy ni ayer.'
        : `La cantidad no puede superar el lote preliminar. Canales disponibles: ${Math.max(0, disponibles)}.`);
      setAlertVisible(true);
      return;
    }

    const personas = [];
    if (cargaPorPersona) {
      if (persona1Nombre.trim() && persona1Peso.trim()) {
        const p1 = parseFloat(persona1Peso);
        if (!isNaN(p1) && p1 > 0) personas.push({ nombre: persona1Nombre.trim(), peso: p1 });
      }
      if (persona2Nombre.trim() && persona2Peso.trim()) {
        const p2 = parseFloat(persona2Peso);
        if (!isNaN(p2) && p2 > 0) personas.push({ nombre: persona2Nombre.trim(), peso: p2 });
      }
      if (personas.length === 0) return;
    }

    setCantidadCanales(cantidad);
    setPersonasCarga(personas);
    setShowConfigModal(false);
    router.push('/entradas/peso-canal');
  };

  const [confirmarFinalizar, setConfirmarFinalizar] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const [alertTipo, setAlertTipo] = useState<'success' | 'error'>('error');

  // Valida el despiece del lote antes de cerrarlo: devuelve el motivo del error o null si está correcto
  const validarDespieceLote = async (loteId: string): Promise<string | null> => {
    if ((await leerCola()).some(p => p.loteId === loteId)) return 'Hay despieces pendientes de subir.';
    const [{ data: lote }, { data: procesos }] = await Promise.all([
      supabase.from('lotes_entrada').select('pesos_canales').eq('id', loteId).single(),
      supabase.from('procesos_despiece').select('estado, peso_padre_kg').eq('lote_id', loteId),
    ]);
    if (!lote) return 'No se pudo leer el lote de entrada.';
    const enProceso = (procesos ?? []).filter(p => p.estado === 'en_proceso').length;
    if (enProceso > 0) return `Hay ${enProceso} despiece(s) en proceso. Finalízalos antes de cerrar el lote.`;
    const finalizados = (procesos ?? []).filter(p => p.estado === 'finalizado');
    if (finalizados.length === 0) return 'El lote no tiene despiece finalizado.';
    const totalKg = ((lote.pesos_canales as { peso: number }[] | null) ?? []).reduce((s, p) => s + (p.peso || 0), 0);
    const usadoKg = finalizados.reduce((s, p) => s + Number(p.peso_padre_kg || 0), 0);
    const restante = totalKg - usadoKg;
    if (restante > 0.001) return `Quedan ${restante.toFixed(2)} kg de canal sin despiezar en este lote.`;
    return null;
  };

  const handleFinalizarLote = async () => {
    setConfirmarFinalizar(false);
    const error = loteEntradaId ? await validarDespieceLote(loteEntradaId) : 'No hay un lote activo.';
    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTipo('error');
      setAlertTitle('Despiece no válido');
      setAlertMessage(error);
      setAlertVisible(true);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    finalizarLote();
    resetDespieceRegistros();
    resetCanalRegistros();
    setAlertTipo('success');
    setAlertTitle('Despiece validado');
    setAlertMessage('El despiece del lote se validó correctamente y el lote quedó finalizado.');
    setAlertVisible(true);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      
      <Header showBack />

      <View style={styles.centerWrapper}>
      <View style={[styles.mainCard, { backgroundColor: colors.card, width: cardWidth, padding: cardPadding }]}>
        <Image
            source={require('../../assets/images/entradas/cuchillo.png')}
            style={styles.iconImage}
        />
        <View style={styles.contentColumn}>
          {!nuevoLoteActivo ? (
            <TouchableOpacity 
              style={[styles.mainButton, { backgroundColor: colors.accent }]}
              onPress={handleNuevoLote}
            >
              <MaterialCommunityIcons name="plus" size={20} color={isDark ? colors.background : colors.card} />
              <Text style={[styles.mainButtonText, { color: isDark ? colors.background : colors.card }]}>Nuevo lote</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity 
              style={[styles.mainButton, { backgroundColor: colors.muted }]}
              disabled
            >
              <MaterialCommunityIcons name="plus" size={20} color="#fff" />
              <Text style={[styles.mainButtonText, { color: colors.onAccent }]}>Nuevo lote</Text>
            </TouchableOpacity>
          )}

          <View style={[styles.stepsContainer, { borderColor: colors.accent }]}>
            <TouchableOpacity 
              style={[styles.subButton, { borderColor: canalCompletado ? colors.disabled : (nuevoLoteActivo ? colors.accent : colors.disabled) }]}
              disabled={!nuevoLoteActivo || canalCompletado}
              onPress={handleCanal}
            >
              <MaterialCommunityIcons name="pig" size={24} color={canalCompletado ? colors.disabled : (nuevoLoteActivo ? colors.text : colors.disabled)} />
              <Text style={[styles.subButtonText, { color: canalCompletado ? colors.disabled : (nuevoLoteActivo ? colors.text : colors.disabled) }]}>
                1. Canal
              </Text>
              {canalCompletado && (
                <MaterialCommunityIcons name="check-circle" size={20} color="#4CAF50" style={{ marginLeft: 8 }} />
              )}
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.subButton, { borderColor: despieceCompletado ? colors.disabled : (despieceHabilitado ? colors.accent : colors.disabled) }]}
              disabled={!despieceHabilitado || despieceCompletado}
              onPress={() => router.push('/entradas/despiece')}
            >
              <MaterialCommunityIcons name="knife" size={24} color={despieceCompletado ? colors.disabled : (despieceHabilitado ? colors.text : colors.disabled)} />
              <Text style={[styles.subButtonText, { color: despieceCompletado ? colors.disabled : (despieceHabilitado ? colors.text : colors.disabled) }]}>
                2. Despiece
              </Text>
              {(despieceCompletado || despieceConDatos) && (
                <MaterialCommunityIcons name="check-circle" size={20} color="#4CAF50" style={{ marginLeft: 8 }} />
              )}
            </TouchableOpacity>
          </View>

          {canalCompletado && despieceCompletado && (
            <TouchableOpacity 
              style={[styles.finalizarButton, { backgroundColor: colors.accent }]}
              onPress={() => setConfirmarFinalizar(true)}
            >
              <MaterialCommunityIcons name="check" size={20} color={isDark ? colors.background : colors.card} />
              <Text style={[styles.finalizarButtonText, { color: isDark ? colors.background : colors.card }]}>Finalizar lote</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      <PendientesDespiece width={cardWidth} />
      </View>

      {/* ——— MODAL CONFIGURACIÓN DE CANALES ——— */}
      <AppModal visible={showConfigModal} onRequestClose={() => setShowConfigModal(false)} width={isMobile ? width * 0.92 : 460} style={modalStyles.content}>
        <Text style={[modalStyles.title, { color: colors.text }]}>Configurar canales</Text>

        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Cantidad de canales a capturar</Text>
        <AppTextField
          placeholder="Ej. 10"
          value={cantidadInput}
          onChangeText={text => setCantidadInput(text.replace(/[^0-9]/g, '').slice(0, 2))}
          keyboardType="number-pad"
        />

        <View style={modalStyles.switchRow}>
          <Text style={[modalStyles.switchLabel, { color: colors.text }]}>Cargado de canales por persona</Text>
          <Switch
            value={cargaPorPersona}
            onValueChange={setCargaPorPersona}
            trackColor={{ false: colors.muted, true: colors.accent }}
            thumbColor={cargaPorPersona ? colors.onAccent : colors.border}
          />
        </View>

        {cargaPorPersona && (
          <>
            <View style={modalStyles.personRow}>
              <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Persona 1</Text>
              <AppTextField
                placeholder="Nombre"
                value={persona1Nombre}
                onChangeText={setPersona1Nombre}
              />
              <AppTextField
                placeholder="Peso (kg)"
                value={persona1Peso}
                onChangeText={text => setPersona1Peso(text.replace(/[^0-9.]/g, '').slice(0, 5))}
                keyboardType="decimal-pad"
              />
            </View>

            <View style={modalStyles.personRow}>
              <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Persona 2 (opcional)</Text>
              <AppTextField
                placeholder="Nombre"
                value={persona2Nombre}
                onChangeText={setPersona2Nombre}
              />
              <AppTextField
                placeholder="Peso (kg)"
                value={persona2Peso}
                onChangeText={text => setPersona2Peso(text.replace(/[^0-9.]/g, '').slice(0, 5))}
                keyboardType="decimal-pad"
              />
            </View>
          </>
        )}

        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setShowConfigModal(false)} style={{ flex: 1 }} />
          <PrimaryButton label="Continuar" onPress={handleConfirmarConfig} disabled={!cantidadInput.trim()} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AppModal visible={confirmarFinalizar} onRequestClose={() => setConfirmarFinalizar(false)} width={isMobile ? width * 0.92 : 400}>
        <Text style={{ color: colors.text, fontSize: fuentes.heading, fontWeight: '700', textAlign: 'center' }}>¿Finalizar lote?</Text>
        <Text style={{ color: colors.muted, textAlign: 'center' }}>Se cerrará el lote actual y podrás iniciar uno nuevo.</Text>
        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="No" onPress={() => setConfirmarFinalizar(false)} style={{ flex: 1 }} />
          <PrimaryButton label="Sí, finalizar" onPress={handleFinalizarLote} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} tipo={alertTipo} onClose={() => setAlertVisible(false)} />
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
  mainCard: {
    borderRadius: 20,
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 20,
  },
  iconImage: {
    width: 120,
    height: 120,
    marginBottom: 16,
    borderRadius: 16,
  },
  contentColumn: {
    width: '100%',
    alignItems: 'center',
  },
  mainButton: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 20,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  mainButtonText: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
  stepsContainer: {
    width: '100%',
    borderWidth: 2,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    gap: 12,
  },
  subButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  subButtonText: {
    marginLeft: 12,
    fontSize: fuentes.small,
    fontWeight: '500',
  },
  finalizarButton: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    alignItems: 'center',
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  finalizarButtonText: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
});

const modalStyles = StyleSheet.create({
  content: {
    borderRadius: 20,
    padding: 24,
    gap: 10,
    alignItems: 'stretch',
    maxHeight: '90%',
  },
  title: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 4,
  },
  fieldLabel: {
    fontSize: fuentes.small,
    fontWeight: '600',
    marginTop: 4,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 12,
  },
  switchLabel: {
    fontSize: fuentes.small,
    fontWeight: '600',
    flexShrink: 1,
  },
  personRow: {
    gap: 6,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 12,
  },
});
