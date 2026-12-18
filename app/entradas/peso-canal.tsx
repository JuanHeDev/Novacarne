import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import AlertModal from '../../components/AlertModal';
import Header from '../../components/Header';
import { useCanal, type PesoRegistro } from '../../contexts/CanalContext';
import { useEntradas } from '../../contexts/EntradasContext';
import { fuentes } from '../../lib/tipografia';

type RegistrosMap = Record<number, number>;

// Peso neto de cada canal (después de destarar) permitido, en kg
const PESO_CANAL_MIN = 40;
const PESO_CANAL_MAX = 80;

export default function PesoCanal() {
  const router = useRouter();
  const { width, isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useTheme();
  const { agregarRegistros } = useCanal();
  const { cantidadCanales, personasCarga } = useEntradas();

  const [showFinalizarModal, setShowFinalizarModal] = useState(false);
  const [numCanal, setNumCanal] = useState(1);
  const [peso, setPeso] = useState('');
  const [pesosMap, setPesosMap] = useState<RegistrosMap>({});
  const [taraMap, setTaraMap] = useState<Record<number, number>>({});

  const cardWidth = isMobile ? width * 0.9 : 400;


  const indiceTara = taraMap[numCanal];
  const taraPeso = indiceTara !== undefined && personasCarga[indiceTara] ? personasCarga[indiceTara].peso : 0;
  const taraActiva = indiceTara !== undefined && personasCarga.length > 0;

  const pesoNumerico = peso && parseFloat(peso) > 0 ? parseFloat(peso) : null;
  const pesoEfectivo = pesoNumerico !== null ? Math.max(0, pesoNumerico - taraPeso) : null;

  const minCanales = cantidadCanales > 0 ? cantidadCanales : 10;

  const guardarCanalActual = () => {
    const nextPesos = { ...pesosMap };
    if (peso) {
      nextPesos[numCanal] = parseFloat(peso);
    } else {
      delete nextPesos[numCanal];
    }
    setPesosMap(nextPesos);

    const nextTara = { ...taraMap };
    if (indiceTara !== undefined) {
      nextTara[numCanal] = indiceTara;
    } else {
      delete nextTara[numCanal];
    }
    setTaraMap(nextTara);
  };

  const toggleTara = (idx: number) => {
    if (taraMap[numCanal] === idx) {
      const next = { ...taraMap };
      delete next[numCanal];
      setTaraMap(next);
    } else {
      setTaraMap({ ...taraMap, [numCanal]: idx });
    }
  };

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertMessage, setAlertMessage] = useState('');

  // Canales (número) cuyo peso neto queda fuera de 40–80 kg
  const canalesFueraDeRango = (mapa: RegistrosMap) => Object.entries(mapa)
    .filter(([canal, bruto]) => {
      const tara = taraMap[Number(canal)];
      const taraKg = tara !== undefined && personasCarga[tara] ? personasCarga[tara].peso : 0;
      const neto = Math.max(0, bruto - taraKg);
      return neto < PESO_CANAL_MIN || neto > PESO_CANAL_MAX;
    })
    .map(([canal]) => Number(canal))
    .sort((a, b) => a - b);

  const avisarPesoFuera = (canales: number[]) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    setAlertMessage(`El peso de canal debe estar entre ${PESO_CANAL_MIN} y ${PESO_CANAL_MAX} kg. Revisa el canal${canales.length > 1 ? 'es' : ''} ${canales.join(', ')}.`);
    setAlertVisible(true);
  };

  const handleFinalizar = () => {
    const pesosConActual = peso ? { ...pesosMap, [numCanal]: parseFloat(peso) } : pesosMap;
    const fuera = canalesFueraDeRango(pesosConActual);
    if (fuera.length > 0) {
      avisarPesoFuera(fuera);
      return;
    }
    setShowFinalizarModal(true);
  };

  const confirmarFinalizar = () => {
    const pesosConActual = peso
      ? { ...pesosMap, [numCanal]: parseFloat(peso) }
      : pesosMap;

    const nuevosRegistros: PesoRegistro[] = Object.entries(pesosConActual).map(([canal, pesoBruto]) => {
      const canalNum = parseInt(canal);
      const tara = taraMap[canalNum];
      const taraPesoCanal = tara !== undefined && personasCarga[tara] ? personasCarga[tara].peso : 0;
      return {
        numCanal: canalNum,
        peso: Math.max(0, pesoBruto - taraPesoCanal),
        fecha: new Date(),
      };
    });
    agregarRegistros(nuevosRegistros);

    const numCanales = nuevosRegistros.length;
    const pesoTotal = nuevosRegistros.reduce((sum, r) => sum + r.peso, 0);
    const pesosCanales = nuevosRegistros.map(r => ({ num_canal: r.numCanal, peso: r.peso }));

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setShowFinalizarModal(false);
    router.replace({
      pathname: '/entradas/lotes-entrada',
      params: {
        numCanales: String(numCanales),
        pesoTotal: String(pesoTotal),
        pesosCanales: JSON.stringify(pesosCanales),
      },
    });
  };

  const handlePrev = () => {
    guardarCanalActual();
    if (numCanal > 1) {
      const prevCanal = numCanal - 1;
      setNumCanal(prevCanal);
      setPeso(pesosMap[prevCanal]?.toString() || '');
    }
  };

  const handleNext = () => {
    if (peso && canalesFueraDeRango({ [numCanal]: parseFloat(peso) }).length > 0) {
      avisarPesoFuera([numCanal]);
      return;
    }
    guardarCanalActual();
    if (numCanal >= minCanales) return;
    setNumCanal(numCanal + 1);
    setPeso(pesosMap[numCanal + 1]?.toString() || '');
  };

  const pesoIngresado = peso || pesosMap[numCanal];
  const conteoMostrar = Object.keys(pesoIngresado ? { ...pesosMap, [numCanal]: parseFloat(peso || '0') } : pesosMap).length;
  const puedeFinalizar = conteoMostrar >= minCanales;
  const canalesFaltantes = minCanales - conteoMostrar;

  return (
    <>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        
        <Header showBack />

        <ScrollView contentContainerStyle={[styles.centerWrapper, { paddingBottom: 16 + insets.bottom }]} showsVerticalScrollIndicator={false}>
          <View style={[styles.card, { backgroundColor: colors.card, width: cardWidth }]}>
          <View style={styles.iconSection}>
            <Text style={[styles.title, { color: colors.text }]}>Peso/Canal</Text>
            <Image
              source={require('../../assets/images/entradas/canal.png')}
              style={[styles.iconImage, isMobile && { width: 120, height: 120 }]}
              contentFit="contain"
            />
          </View>

          <View style={styles.inputRow}>
            <View style={[styles.numCanalContainer, { borderColor: colors.accent }]}>
              <Text style={[styles.label, { color: colors.text }]}>N° Canal</Text>
              <Text style={[styles.numCanal, { color: colors.text }]}>{numCanal}</Text>
            </View>

            <View style={[styles.inputPesoContainer, { borderColor: colors.accent }]}>
              <Text style={[styles.label, { color: colors.text }]}>Peso (kg)</Text>
              <View style={styles.inputRowInner}>
                <TextInput
                  style={[styles.inputPeso, { color: colors.text }]}
                  placeholder="0.00"
                  placeholderTextColor={colors.muted}
                  value={peso}
                  onChangeText={(text) => {
                    const filtered = text.replace(/[^0-9.]/g, '');
                    const parts = filtered.split('.');
                    if (parts.length > 1) {
                      const newValue = parts[0].slice(0, 3) + '.' + parts[1].slice(0, 2);
                      setPeso(newValue);
                    } else {
                      const newValue = parts[0].slice(0, 3);
                      setPeso(newValue);
                    }
                  }}
                  keyboardType="decimal-pad"
                  textAlign="center"
                />
              </View>
            </View>
          </View>

          {pesoEfectivo !== null && taraActiva && (
            <View style={styles.taraResumen}>
              <Text style={[styles.taraResumenText, { color: colors.accent }]}>
                Destare: -{taraPeso.toFixed(2)} kg → Canal: {pesoEfectivo.toFixed(2)} kg
              </Text>
            </View>
          )}

          {personasCarga.length > 0 && (
            <View style={styles.taraSection}>
              <Text style={[styles.label, { color: colors.text }]}>Carga por persona (tara)</Text>
              {personasCarga.map((p, idx) => {
                const activa = taraMap[numCanal] === idx;
                return (
                  <TouchableOpacity
                    key={`${p.nombre}-${idx}`}
                    style={[
                      styles.taraButton,
                      { borderColor: activa ? colors.accent : colors.disabled },
                      activa && { backgroundColor: colors.accent + '22' },
                    ]}
                    onPress={() => toggleTara(idx)}
                  >
                    <MaterialCommunityIcons
                      name={activa ? 'scale-balance' : 'scale-unbalanced'}
                      size={20}
                      color={activa ? colors.accent : colors.disabled}
                    />
                    <Text style={[styles.taraButtonText, { color: activa ? colors.accent : colors.disabled }]}>
                      {p.nombre} ({p.peso.toFixed(2)} kg)
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <View style={styles.navButtons}>
            <TouchableOpacity accessibilityLabel="Canal anterior" 
              style={[styles.navButton, { borderColor: colors.accent }]}
              onPress={handlePrev}
            >
              <MaterialCommunityIcons name="arrow-left" size={28} color={colors.accent} />
            </TouchableOpacity>

            <TouchableOpacity accessibilityLabel="Canal siguiente" 
              style={[styles.navButton, { borderColor: numCanal >= minCanales ? colors.border : colors.accent }]}
              disabled={numCanal >= minCanales}
              onPress={handleNext}
            >
              <MaterialCommunityIcons 
                name="arrow-right" 
                size={28} 
                color={numCanal >= minCanales ? colors.border : (peso ? colors.accent : colors.border)} 
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity 
            style={[styles.finalizarButton, { backgroundColor: puedeFinalizar ? colors.accent : colors.muted }]}
            onPress={puedeFinalizar ? handleFinalizar : undefined}
          >
            <Text style={[styles.finalizarButtonText, { color: puedeFinalizar ? (isDark ? colors.background : colors.card) : colors.border }]}>
              {puedeFinalizar ? 'Finalizar' : `Faltan ${canalesFaltantes} canales`}
            </Text>
          </TouchableOpacity>
        </View>
        </ScrollView>
      </View>

      <AppModal visible={showFinalizarModal} style={modalStyles.content}>
        <Text style={[modalStyles.title, { color: colors.text }]}>¿Finalizar Pesaje?</Text>
<Text style={[modalStyles.message, { color: colors.text }]}>
          {conteoMostrar} canales pesados (mínimo: {minCanales})
        </Text>
        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setShowFinalizarModal(false)} style={{ flex: 1 }} />
          <PrimaryButton label="Aceptar" onPress={confirmarFinalizar} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AlertModal visible={alertVisible} title="Peso fuera de rango" message={alertMessage} tipo="error" onClose={() => setAlertVisible(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerWrapper: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
  },
  card: {
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    alignSelf: 'center',
  },
  iconSection: {
    marginBottom: 16,
    alignItems: 'center',
  },
  title: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  iconImage: {
    width: 200,
    height: 200,
  },
  inputRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
    marginBottom: 20,
  },
  numCanalContainer: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  label: {
    fontSize: fuentes.caption,
    fontFamily: 'Montserrat',
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  numCanal: {
    fontSize: fuentes.display,
    fontFamily: 'Montserrat',
    fontWeight: '700',
    textAlign: 'center',
  },
  inputPesoContainer: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  inputRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputPeso: {
    flex: 1,
    fontSize: fuentes.display,
    fontFamily: 'Montserrat',
    fontWeight: '700',
    textAlign: 'center',
  },
  taraResumen: {
    width: '100%',
    marginBottom: 12,
    alignItems: 'center',
  },
  taraResumenText: {
    fontSize: fuentes.small,
    fontWeight: '700',
  },
  taraSection: {
    width: '100%',
    marginBottom: 16,
    gap: 8,
  },
  taraButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  taraButtonText: {
    fontSize: fuentes.small,
    fontWeight: '600',
  },
  navButtons: {
    flexDirection: 'row',
    gap: 40,
    marginBottom: 24,
  },
  navButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  finalizarButton: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  finalizarButtonText: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
});

const modalStyles = StyleSheet.create({
  content: {
    width: '80%',
    maxWidth: 300,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  title: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  message: {
    fontSize: fuentes.bodyLg,
    marginBottom: 24,
    textAlign: 'center',
  },
  buttons: {
    flexDirection: 'row',
    gap: 16,
    width: '100%',
  },
});
