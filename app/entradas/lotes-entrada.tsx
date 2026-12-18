import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { ActivityIndicator, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useTheme } from '../../contexts/ThemeContext';
import { useEntradas } from '../../contexts/EntradasContext';
import Header from '../../components/Header';
import AlertModal from '../../components/AlertModal';
import { supabase } from '../../lib/supabase';
import { getPerfil } from '../../lib/perfil';
import { fuentes } from '../../lib/tipografia';

const PROVEEDOR_FIJO = 'Rastro Delta';

// Campo numérico de solo dígitos (con punto o coma si decimal)
function CampoNumerico({ label, value, onChange, decimal, icon }: { label: string; value: string; onChange: (v: string) => void; decimal?: boolean; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <MaterialCommunityIcons name={icon} size={14} color={colors.accent} />
        <Text style={{ color: colors.muted, fontSize: fuentes.caption, fontWeight: '600' }}>{label}</Text>
      </View>
      <TextInput
        value={value}
        onChangeText={t => onChange(decimal ? t.replace(/[^0-9.,]/g, '') : t.replace(/[^0-9]/g, ''))}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        style={{ borderWidth: 1.5, borderRadius: 12, borderColor: colors.accent + '66', backgroundColor: colors.card, color: colors.text, paddingHorizontal: 12, height: 46, fontSize: 16, fontWeight: '600' }}
      />
    </View>
  );
}

interface PreliminarOption {
  id: string;
  fecha_compra: string;
  cantidad_cerdo_en_pie: number;
}

interface SucursalOption {
  id: string;
  nombre: string;
}

const getDayRange = (daysAgo: number) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - daysAgo);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start: start.toISOString(), end: end.toISOString() };
};

export default function LotesEntrada() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { width, isMobile, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();
  const { completarCanal, setLoteEntradaId } = useEntradas();
  const [notas, setNotas] = useState('');
  const [canalesNacionales, setCanalesNacionales] = useState('');
  const [canalesExtranjeros, setCanalesExtranjeros] = useState('');
  const [cabezasCant, setCabezasCant] = useState('');
  const [cabezasKgTxt, setCabezasKgTxt] = useState('');

  const [showSeleccionModal, setShowSeleccionModal] = useState(false);
  const [cargandoOpciones, setCargandoOpciones] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [preliminares, setPreliminares] = useState<PreliminarOption[]>([]);
  const [preliminarId, setPreliminarId] = useState<string | null>(null);
  const [sucursales, setSucursales] = useState<SucursalOption[]>([]);
  const [showSucursalDropdown, setShowSucursalDropdown] = useState(false);
  const [sucursalId, setSucursalId] = useState<string | null>(null);
  const [esAdmin, setEsAdmin] = useState(false);
  const [usuarioCaptura, setUsuarioCaptura] = useState('');

  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  const numCanales = params.numCanales ? parseInt(Array.isArray(params.numCanales) ? params.numCanales[0] : params.numCanales) : 0;
  const pesoTotal = params.pesoTotal ? parseFloat(Array.isArray(params.pesoTotal) ? params.pesoTotal[0] : params.pesoTotal) : 0;

  const pesosCanalesRaw = params.pesosCanales ? (Array.isArray(params.pesosCanales) ? params.pesosCanales[0] : params.pesosCanales) : null;
  let pesosCanales: unknown[] = [];
  if (pesosCanalesRaw) {
    try { pesosCanales = JSON.parse(pesosCanalesRaw); } catch { pesosCanales = []; }
  }

  const mostrarNumCanales = numCanales > 0 ? numCanales : '--';
  const mostrarPesoTotal = pesoTotal > 0 ? pesoTotal.toFixed(2) : '--';

  // En web la tarjeta es más ancha (con tope) y queda centrada en la ventana
  const cardWidth = isWeb ? Math.min(Math.max(width * 0.5, 640), 980) : isMobile ? width * 0.9 : 420;
  // Tarjeta alargada: ocupa casi toda la altura disponible (en web tiene un tope para no estirarse de más)
  const { height: alturaVentana } = useWindowDimensions();
  // La tarjeta crece con su contenido y tiene tope con la altura de la ventana; si no cabe, la lista hace scroll
  const cardMaxHeight = alturaVentana - (isWeb ? 150 : 140);

  const fetchPreliminares = async () => {
    setCargandoOpciones(true);
    setPreliminares([]);
    setPreliminarId(null);

    for (let dias = 0; dias <= 1; dias++) {
      const { start, end } = getDayRange(dias);
      const { data, error } = await supabase
        .from('preliminar_lote')
        .select('id, fecha_compra, cantidad_cerdo_en_pie')
        .is('deleted_at', null)
        .gte('fecha_compra', start)
        .lt('fecha_compra', end)
        .order('fecha_compra', { ascending: false });

      if (error) {
        console.error('Error fetching preliminar_lote:', JSON.stringify(error, null, 2));
        break;
      }

      if (data && data.length > 0) {
        setPreliminares(data);
        break;
      }
    }

    setCargandoOpciones(false);
  };

  const fetchSucursales = async () => {
    const { data, error } = await supabase
      .from('sucursales')
      .select('id, nombre')
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('nombre');

    if (error) {
      console.error('Error fetching sucursales:', JSON.stringify(error, null, 2));
      return;
    }
    setSucursales(data || []);
  };

  const fetchPerfil = async () => {
    const perfil = await getPerfil();
    if (!perfil) return;

    setEsAdmin(perfil.rol === 'administrador');
    setSucursalId(perfil.sucursal_id);
    setUsuarioCaptura(perfil.nombre_completo);
  };

  // Origen de canales y cabezas: todo obligatorio; nacionales + extranjeros = canales del lote
  const validarOrigen = (): { error: string } | { nacionales: number; extranjeros: number; cabezasCantidad: number; cabezasKg: number } => {
    const nacionales = parseInt(canalesNacionales, 10);
    const extranjeros = parseInt(canalesExtranjeros, 10);
    const cabezasCantidad = parseInt(cabezasCant, 10);
    const cabezasKg = parseFloat(cabezasKgTxt.replace(',', '.'));
    if (isNaN(nacionales) || isNaN(extranjeros) || nacionales < 0 || extranjeros < 0) {
      return { error: 'Captura cuántos canales fueron nacionales y cuántos americanos.' };
    }
    if (nacionales + extranjeros !== numCanales) {
      return { error: `Nacionales (${nacionales}) + americanos (${extranjeros}) debe ser igual a los ${numCanales} canales del lote.` };
    }
    if (isNaN(cabezasCantidad) || cabezasCantidad <= 0) return { error: 'Captura la cantidad de cabezas de cerdo.' };
    // Regla: 1 cabeza por cada 2 canales
    if (cabezasCantidad * 2 !== numCanales) {
      return { error: `Debe haber 1 cabeza por cada 2 canales. Con ${numCanales} canales se esperan ${numCanales / 2} cabezas (capturaste ${cabezasCantidad}).` };
    }
    if (isNaN(cabezasKg) || cabezasKg <= 0) return { error: 'Captura los kg totales de las cabezas de cerdo.' };
    // Cada cabeza entre 5 y 15 kg: se valida sobre el total (cabezas × 5 a cabezas × 15)
    if (cabezasKg < cabezasCantidad * 5 || cabezasKg > cabezasCantidad * 15) {
      return { error: `Cada cabeza debe pesar entre 5 y 15 kg. Con ${cabezasCantidad} cabezas, el total debe estar entre ${cabezasCantidad * 5} y ${cabezasCantidad * 15} kg.` };
    }
    return { nacionales: nacionales, extranjeros, cabezasCantidad, cabezasKg };
  };

  const handleAceptar = () => {
    const origen = validarOrigen();
    if ('error' in origen) {
      setAlertTitle('Datos incompletos');
      setAlertMessage(origen.error);
      setAlertVisible(true);
      return;
    }
    setShowSeleccionModal(true);
  };

  const handleConfirmarSeleccion = async () => {
    if (!preliminarId || !sucursalId || guardando) return;
    const origen = validarOrigen();
    if ('error' in origen) {
      setAlertTitle('Datos incompletos');
      setAlertMessage(origen.error);
      setAlertVisible(true);
      return;
    }

    setGuardando(true);

    const { data: pre, error: errPre } = await supabase
      .from('preliminar_lote')
      .select('cantidad_cerdo_en_pie')
      .eq('id', preliminarId)
      .single();

    if (errPre || !pre) {
      setGuardando(false);
      setAlertTitle('Error');
      setAlertMessage('No se pudo validar el lote preliminar.');
      setAlertVisible(true);
      return;
    }

    const { data: capturas } = await supabase
      .from('lotes_entrada')
      .select('cantidad_canales')
      .eq('preliminar_lote_id', preliminarId);

    const esperados = pre.cantidad_cerdo_en_pie * 2;
    const capturados = (capturas || []).reduce((s, c) => s + (c.cantidad_canales ?? 0), 0);

    if (capturados + numCanales > esperados) {
      setGuardando(false);
      setAlertTitle('Excede el límite de canales');
      setAlertMessage(
        `Este lote preliminar permite máximo ${esperados} canales (${pre.cantidad_cerdo_en_pie} cerdos × 2). ` +
        `Ya hay ${capturados} canales capturados y este lote agrega ${numCanales}.`
      );
      setAlertVisible(true);
      return;
    }

    const payload = {
      fecha_recepcion: new Date().toISOString(),
      cantidad_canales: numCanales,
      proveedor: PROVEEDOR_FIJO,
      notas: notas.trim() || null,
      preliminar_lote_id: preliminarId,
      sucursal_id: sucursalId,
      pesos_canales: pesosCanales.length > 0 ? pesosCanales : null,
      // peso_total_lote es generada desde peso_bruto; pesoTotal ya viene neto de tara por canal
      peso_bruto: pesoTotal > 0 ? pesoTotal : null,
      capturado_por: usuarioCaptura || null,
      canales_nacionales: origen.nacionales,
      canales_extranjeros: origen.extranjeros,
      cabezas_cantidad: origen.cabezasCantidad,
      cabezas_kg: origen.cabezasKg,
    };

    const { data: loteCreado, error } = await supabase
      .from('lotes_entrada')
      .insert(payload)
      .select('id')
      .single();

    setGuardando(false);

    if (error) {
      console.error('INSERT error:', JSON.stringify(error, null, 2));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('Error al registrar');
      setAlertMessage(`${error.message}${error.hint ? '\n\n' + error.hint : ''}${error.details ? '\n\n' + error.details : ''}`);
      setAlertVisible(true);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setLoteEntradaId(loteCreado.id);
    setShowSeleccionModal(false);
    completarCanal();
    router.back();
  };

  useEffect(() => {
    fetchPreliminares();
    fetchSucursales();
    fetchPerfil();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Header showBack />

      <View style={styles.centerWrapper}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, width: cardWidth, maxHeight: cardMaxHeight }]}>
          <View style={[styles.banner, { backgroundColor: colors.accent }]}>
            <MaterialCommunityIcons name="clipboard-list-outline" size={30} color={colors.onAccent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.bannerTitulo, { color: colors.onAccent }]}>Lote de entrada</Text>
              <Text style={[styles.bannerSub, { color: colors.onAccent }]}>{PROVEEDOR_FIJO} · Canales y cabezas</Text>
            </View>
          </View>

          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
          <View style={styles.infoRow}>
            <View style={styles.iconColumn}>
              <Image
                source={require('../../assets/images/entradas/cerdo.png')}
                style={styles.pigIcon}
                contentFit="contain"
              />
            </View>

            <View style={styles.dataColumn}>
              <View style={[styles.dataItem, { borderColor: colors.accent }]}>
                <Text style={[styles.dataLabel, { color: colors.text }]}>N° Canales</Text>
                <Text style={[styles.dataValue, { color: colors.text }]}>{mostrarNumCanales}</Text>
              </View>

              <View style={[styles.dataItem, { borderColor: colors.accent }]}>
                <Text style={[styles.dataLabel, { color: colors.text }]}>Peso Total (kg)</Text>
                <Text style={[styles.dataValue, { color: colors.text }]}>{mostrarPesoTotal}</Text>
              </View>
            </View>
          </View>

          <View style={isWeb ? styles.filaSecciones : undefined}>
          <View style={[styles.notesContainer, { backgroundColor: colors.accent + '0d' }, isWeb && { flex: 1 }]}>
            <Text style={[styles.dataLabel, { color: colors.text }]}>Notas (opcional)</Text>
            <TextInput
              style={[styles.notesInput, { borderColor: colors.accent, color: colors.text }]}
              placeholder="Agregar notas..."
              placeholderTextColor={colors.muted}
              value={notas}
              onChangeText={setNotas}
              multiline
              numberOfLines={3}
            />
          </View>

          <View style={[styles.notesContainer, { backgroundColor: colors.accent + '0d' }, isWeb && { flex: 1 }]}>
            <Text style={[styles.dataLabel, { color: colors.text }]}>Origen de canales</Text>
            <View style={[styles.filaCampos, isMobile && { flexDirection: 'column' }]}>
              <CampoNumerico label="Nacionales" icon="flag" value={canalesNacionales} onChange={setCanalesNacionales} />
              <CampoNumerico label="Americanos" icon="earth" value={canalesExtranjeros} onChange={setCanalesExtranjeros} />
            </View>
          </View>

          <View style={[styles.notesContainer, { backgroundColor: colors.accent + '0d' }, isWeb && { flex: 1 }]}>
            <Text style={[styles.dataLabel, { color: colors.text }]}>Cabezas de cerdo</Text>
            <View style={[styles.filaCampos, isMobile && { flexDirection: 'column' }]}>
              <CampoNumerico label="Cantidad (unid.)" icon="pig-variant" value={cabezasCant} onChange={setCabezasCant} />
              <CampoNumerico label="Kg totales" icon="scale-bathroom" value={cabezasKgTxt} onChange={setCabezasKgTxt} decimal />
            </View>
          </View>
          </View>

          <TouchableOpacity
            style={[
              styles.acceptButton,
              { backgroundColor: colors.accent }
            ]}
            onPress={handleAceptar}
          >
            <Text style={[styles.acceptButtonText, { color: colors.onAccent }]}>Aceptar</Text>
          </TouchableOpacity>
          </ScrollView>
        </View>
      </View>

      {/* ——— MODAL SELECCIÓN LOTE PRELIMINAR + SUCURSAL ——— */}
      <AppModal visible={showSeleccionModal} onRequestClose={() => !guardando && setShowSeleccionModal(false)} width={isMobile ? width * 0.9 : 480} style={modalStyles.content}>
        <Text style={[modalStyles.title, { color: colors.text }]}>Lote preliminar</Text>
        <Text style={[modalStyles.subtitle, { color: colors.text + '99' }]}>
          Selecciona el lote de hoy (o el del día anterior si no existe)
        </Text>

        {cargandoOpciones ? (
          <ActivityIndicator size="large" color={colors.accent} style={{ marginVertical: 24 }} />
        ) : preliminares.length === 0 ? (
          <Text style={{ color: colors.muted, textAlign: 'center', marginVertical: 24, fontSize: fuentes.small }}>
            No hay lotes preliminares registrados hoy ni ayer.
          </Text>
        ) : (
          preliminares.map((p) => {
            const seleccionado = preliminarId === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                style={[modalStyles.optionItem, { borderColor: seleccionado ? colors.accent : colors.muted }]}
                onPress={() => setPreliminarId(p.id)}
              >
                <MaterialCommunityIcons
                  name={seleccionado ? 'radiobox-marked' : 'radiobox-blank'}
                  size={22}
                  color={seleccionado ? colors.accent : colors.muted}
                />
                <View style={modalStyles.optionInfo}>
                  <Text style={[modalStyles.optionTitle, { color: colors.text }]}>
                    {new Date(p.fecha_compra).toLocaleDateString('es-CO')}
                  </Text>
                  <Text style={[modalStyles.optionDetail, { color: colors.text + '99' }]}>
                    {p.cantidad_cerdo_en_pie} cerdos
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })
        )}

        <Text style={[modalStyles.fieldLabel, { color: colors.text }]}>Sucursal</Text>
        {esAdmin ? (
          <>
            <TouchableOpacity
              style={[styles.dropdown, { borderColor: colors.accent, zIndex: 100 }]}
              onPress={() => setShowSucursalDropdown(!showSucursalDropdown)}
            >
              <Text style={[styles.dropdownText, { color: sucursalId ? colors.text : colors.muted }]}>
                {sucursales.find(s => s.id === sucursalId)?.nombre || 'Seleccionar'}
              </Text>
              <MaterialCommunityIcons name="chevron-down" size={20} color={colors.text} />
            </TouchableOpacity>

            {showSucursalDropdown && (
              <View style={[styles.dropdownMenu, { backgroundColor: colors.card, borderColor: colors.accent, zIndex: 200 }]}>
                {sucursales.map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={styles.dropdownItem}
                    onPress={() => {
                      setSucursalId(s.id);
                      setShowSucursalDropdown(false);
                    }}
                  >
                    <Text style={[styles.dropdownItemText, { color: colors.text }]}>{s.nombre}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        ) : (
          <View style={[styles.dropdown, styles.dropdownLocked, { borderColor: colors.accent }]}>
            <Text style={[styles.dropdownText, { color: colors.text }]}>
              {sucursales.find(s => s.id === sucursalId)?.nombre || 'Cargando...'}
            </Text>
            <MaterialCommunityIcons name="lock" size={18} color={colors.text + '99'} />
          </View>
        )}

        <View style={modalStyles.buttons}>
          <PrimaryButton variant="outline" label="Cancelar" onPress={() => setShowSeleccionModal(false)} disabled={guardando} style={{ flex: 1 }} />
          <PrimaryButton label={guardando ? 'Guardando...' : 'Confirmar'} onPress={handleConfirmarSeleccion} disabled={!preliminarId || !sucursalId || guardando} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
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
  card: {
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 22,
    paddingVertical: 20,
  },
  bannerTitulo: {
    fontSize: fuentes.title,
    fontWeight: '800',
  },
  bannerSub: {
    fontSize: fuentes.caption,
    opacity: 0.85,
    marginTop: 2,
  },
  contenido: {
    padding: 20,
    gap: 6,
  },
  infoRow: {
    width: '100%',
    gap: 16,
  },
  iconColumn: {
    alignItems: 'center',
    marginBottom: 16,
  },
  pigIcon: {
    width: 100,
    height: 100,
  },
  dataColumn: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  dataItem: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
  },
  dataLabel: {
    fontSize: fuentes.caption,
    fontWeight: '600',
    marginBottom: 4,
  },
  dataValue: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
  },
  filaCampos: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    alignSelf: 'stretch',
  },
  filaSecciones: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'stretch',
  },
  notesContainer: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    gap: 6,
    alignSelf: 'center',
  },
  dropdown: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
    marginLeft: 0,
  },
  dropdownText: {
    fontSize: fuentes.small,
  },
  dropdownLocked: {
    backgroundColor: 'rgba(128,128,128,0.1)',
  },
  dropdownMenu: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
    zIndex: 100,
    elevation: 5,
  },
  dropdownItem: {
    padding: 12,
  },
  dropdownItemText: {
    fontSize: fuentes.small,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  acceptButton: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 18,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  acceptButtonText: {
    fontSize: fuentes.bodyLg,
    fontWeight: 'bold',
  },
});

const modalStyles = StyleSheet.create({
  content: {
    borderRadius: 20,
    padding: 24,
    gap: 8,
    alignItems: 'center',
    maxHeight: '85%',
  },
  title: {
    fontSize: fuentes.title,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: fuentes.small,
    marginBottom: 8,
    textAlign: 'center',
  },
  fieldLabel: {
    fontSize: fuentes.small,
    fontWeight: '600',
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  optionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    width: '100%',
  },
  optionInfo: {
    flex: 1,
  },
  optionTitle: {
    fontSize: fuentes.body,
    fontWeight: '600',
  },
  optionDetail: {
    fontSize: fuentes.caption,
    marginTop: 2,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 16,
  },
});
