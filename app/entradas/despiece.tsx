import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SkeletonList } from '../../components/ui/Skeleton';
import { useTheme } from '../../contexts/ThemeContext';
import { useDespiece, type CorteTara, type Registro } from '../../contexts/DespieceContext';
import { useEntradas } from '../../contexts/EntradasContext';
import Header from '../../components/Header';
import AppModal from '../../components/ui/AppModal';
import { getPerfil } from '../../lib/perfil';
import AlertModal from '../../components/AlertModal';
import { supabase } from '../../lib/supabase';
import { aCortes, esRechazo, kgEnCola, piezasEnCola, type SnapshotLote } from '../../lib/colaDespiece';
import { claveSnapshot, guardarPendiente, leerCola, nuevoId, quitarPendiente, sincronizarCola, useCola } from '../../lib/envioDespiece';
import { cargarEstado, guardarEstado } from '../../lib/persistencia';
import { fuentes } from '../../lib/tipografia';
import { useTipografia } from '../../hooks/useTipografia';

interface ProductoDespiece {
  id: string;
  codigo: string;
  nombre: string;
  categoria: string;
  sub_categoria: string | null;
}

type Step = 'categoria' | 'corte' | 'tara';

const ordenPasos: Record<Step, number> = { categoria: 1, corte: 2, tara: 3 };

const taraOpciones = [
  { id: 1, nombre: 'Diablito', peso: '16kg', icono: 'truck-delivery' },
  { id: 2, nombre: 'Tina metal 1', peso: '5kg', icono: 'water' },
  { id: 3, nombre: 'Tina metal 2', peso: '8kg', icono: 'water' },
  { id: 4, nombre: 'Tina naranja', peso: '2.3kg', icono: 'pot-steam' },
  { id: 5, nombre: 'Cajas buche', peso: '0.5kg', icono: 'cube-outline' },
  { id: 6, nombre: 'Charola 1', peso: '0.5kg', icono: 'square-outline' },
  { id: 7, nombre: 'Charola 2', peso: '1.1kg', icono: 'square-outline' },
];

const ESPERA_LECTURA_MS = 5_000;
// Sin reintentos y con límite: con señal débil se pasa pronto a los datos guardados
function limiteLectura() {
  const control = new AbortController();
  setTimeout(() => control.abort(), ESPERA_LECTURA_MS);
  return control.signal;
}

const CLAVE_PRODUCTOS = 'novacarne_productos_despiece';

const TARA_ESPECIAL = { id: 99, nombre: 'Tara especial', peso: '0kg', icono: 'scale' };

function parsePeso(pesoStr: string): number {
  return parseFloat(pesoStr.replace('kg', '')) || 0;
}

function iconoSubcategoria(cat: string): string {
  const c = cat.toLowerCase();
  if (c.includes('primario')) return 'food-steak';
  if (c.includes('especial')) return 'chef-hat';
  if (c.includes('despojo') || c.includes('menudencia')) return 'stomach';
  if (c.includes('grasa') || c.includes('cuero')) return 'water';
  if (c.includes('hueso')) return 'bone';
  return 'food-steak';
}

export default function Despiece() {
  const router = useRouter();
  const { width, isMobile, isTablet, isWeb } = useBreakpoint();
  const { isDark, colors } = useTheme();
  const [showFinalizarModal, setShowFinalizarModal] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  const [step, setStep] = useState<Step>('categoria');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [corte, setCorte] = useState<string | null>(null);
  const [peso, setPeso] = useState('');

  const [aplicaTara, setAplicaTara] = useState<boolean | null>(null);
  const [taraItem, setTaraItem] = useState<{ id: number; nombre: string; peso: string; icono: string } | null>(null);
  const [taraEspecial, setTaraEspecial] = useState(false);
  const [taraEspecialPeso, setTaraEspecialPeso] = useState('');
  const [taraCantidad, setTaraCantidad] = useState('');

  const { userId, registros, agregarRegistro, actualizarRegistro, eliminarRegistro, resetRegistros } = useDespiece();
  const { completarDespiece, setDespieceCompletado, setDespieceConDatos, loteEntradaId } = useEntradas();
  // Ajuste de un periodo ya finalizado (solo admin): reutiliza esta pantalla
  const params = useLocalSearchParams<{ ajuste?: string; lote?: string; corregir?: string }>();
  const ajusteId = typeof params.ajuste === 'string' ? params.ajuste : undefined;
  const esAjuste = !!ajusteId;
  // Corrección de un pendiente rechazado: conserva su id
  const corregirId = typeof params.corregir === 'string' ? params.corregir : undefined;
  const loteActivo = esAjuste || corregirId ? (typeof params.lote === 'string' ? params.lote : null) : loteEntradaId;
  const cola = useCola();
  const [guardando, setGuardando] = useState(false);
  const [verificando, setVerificando] = useState(false);
  // Candado síncrono: un segundo toque no puede abrir otro envío del mismo despiece
  const ocupadoRef = useRef(false);
  // Salida diferida: el aviso de "Pendiente de subir" se lee antes de cambiar de pantalla
  const alCerrarRef = useRef<(() => void) | null>(null);
  const pendienteLote = !esAjuste && !guardando && cola.some(p => p.loteId === loteActivo && p.id !== corregirId);
  const [motivo, setMotivo] = useState('');
  const cargadoAjusteRef = useRef(false);
  const [editId, setEditId] = useState<string | null>(null);
  // Kg de canal pendientes del lote (transformación kg canal -> kg cortes)
  const [kgDisponibles, setKgDisponibles] = useState(0);
  const [piezasDisponibles, setPiezasDisponibles] = useState(0);
  const [kgPorPieza, setKgPorPieza] = useState(0);
  const [cerrarLote, setCerrarLote] = useState(false);

  const [productos, setProductos] = useState<ProductoDespiece[]>([]);
  const [cargandoProductos, setCargandoProductos] = useState(true);

  const puedeFinalizar = registros.length > 0 && !guardando;

  useEffect(() => {
    fetchProductos();
  }, []);

  // Captura cerrada = lote sin despiece posible (ni nuevo ni ajuste): se regresa a Entradas
  const [loteCerrado, setLoteCerrado] = useState(false);
  useEffect(() => {
    if (!loteActivo) return;
    let activo = true;
    supabase.from('lotes_entrada').select('captura_cerrada').eq('id', loteActivo).single().then(({ data }) => {
      if (!activo || !data?.captura_cerrada) return;
      setLoteCerrado(true);
      setAlertTitle('Captura cerrada'); setAlertMessage('La captura de este lote ya está cerrada; no se puede despiezar.'); setAlertVisible(true);
    });
    return () => { activo = false; };
  }, [loteActivo]);

  // Guarda los datos del lote mientras hay red, para poder finalizar sin ella
  useEffect(() => {
    if (loteActivo && !esAjuste) leerCanalesLote(corregirId);
  }, [loteActivo]);

  // Ajuste: carga los cortes del periodo como registros editables
  useEffect(() => {
    if (!esAjuste || cargadoAjusteRef.current) return;
    cargadoAjusteRef.current = true;
    (async () => {
      const { data, error } = await supabase
        .from('despiece_lote')
        .select('peso_bruto, peso_tara, producto_id, productos(nombre, sub_categoria)')
        .eq('proceso_id', ajusteId);
      if (error) {
        setAlertTitle('No se pudo cargar el periodo'); setAlertMessage(error.message); setAlertVisible(true);
        return;
      }
      // Si el periodo original cerró el lote (tenía merma), el ajuste conserva ese cierre por defecto
      const { data: proc } = await supabase.from('procesos_despiece').select('peso_padre_kg').eq('id', ajusteId).single();
      const kgOriginalCortes = (data ?? []).reduce((s, c) => s + Number(c.peso_bruto) - Number(c.peso_tara ?? 0), 0);
      setCerrarLote(Number(proc?.peso_padre_kg ?? 0) - kgOriginalCortes > 0.001);

      resetRegistros();
      (data ?? []).forEach((c, i) => {
        const prod = Array.isArray(c.productos) ? c.productos[0] : c.productos;
        const bruto = Number(c.peso_bruto);
        const tara = Number(c.peso_tara ?? 0);
        agregarRegistro({
          id: `${Date.now()}-${i}`,
          categoria: prod?.sub_categoria ?? '',
          corte: prod?.nombre ?? '',
          productoId: c.producto_id,
          peso: bruto,
          pesoReal: bruto - tara,
        });
      });
    })();
  }, []);

  // Corrección: carga los cortes del pendiente rechazado. La cola no se toca hasta finalizar;
  // al salir se limpia la captura (también con el botón atrás del sistema)
  useEffect(() => {
    if (!corregirId) return;
    leerCola().then(pendientes => {
      const pendiente = pendientes.find(p => p.id === corregirId);
      if (!pendiente) return router.back();
      resetRegistros();
      pendiente.registros.forEach(agregarRegistro);
    });
    return () => resetRegistros();
  }, []);

  const fetchProductos = async () => {
    setCargandoProductos(true);
    const { data, error } = await supabase
      .from('productos')
      .select('id, codigo, nombre, categoria, sub_categoria')
      .eq('categoria', 'carnes')
      .is('deleted_at', null)
      .order('nombre', { ascending: true });
    // Una lista vacía (sesión sin refrescar) no pisa el catálogo guardado
    if (!error && data?.length) {
      setProductos(data);
      guardarEstado(CLAVE_PRODUCTOS, data);
    } else {
      const guardados = await cargarEstado<ProductoDespiece[]>(CLAVE_PRODUCTOS);
      if (guardados) setProductos(guardados);
      else if (error) console.error('Error fetching productos:', JSON.stringify(error, null, 2));
    }
    setCargandoProductos(false);
  };


  // Web: tarjeta de pasos a la izquierda y registros a la derecha. Móvil/tablet: una columna centrada.
  // El padding horizontal del contenedor es 16 por lado, por eso se resta 32.
  const cardWidth = isWeb ? 560 : isTablet ? Math.min(700, width - 32) : width - 32;
  const registrosWidth = 420;
  const catItemWidth = isMobile ? '47%' : isTablet ? '30%' : '22%';
  const corteItemWidth = isMobile ? '47%' : isTablet ? '30%' : '30%';
  const pasoLineWidth = isWeb ? 60 : isTablet ? 50 : 30;
  const titleSize = useTipografia().display;
  const cardPadding = isWeb ? 32 : isTablet ? 28 : 20;

  const categorias = Array.from(new Set(productos.map(p => p.sub_categoria?.trim()).filter(Boolean) as string[])).sort();

  const cortes = categoria ? productos.filter(p => p.sub_categoria === categoria) : [];

  function resetForm() {
    setCategoria(null);
    setCorte(null);
    setPeso('');
    setAplicaTara(null);
    setTaraItem(null);
    setTaraEspecial(false);
    setTaraEspecialPeso('');
    setTaraCantidad('');
    setStep('categoria');
    setEditId(null);
  }

  function handleSelectCategoria(cat: string) {
    setCategoria(cat);
    setCorte(null);
    setPeso('');
    setAplicaTara(null);
    setTaraItem(null);
    setTaraEspecial(false);
    setTaraEspecialPeso('');
    setTaraCantidad('');
    setStep('corte');
  }

  function handleSelectCorte(corteNombre: string) {
    setCorte(corteNombre);
    setPeso('');
  }

  function seleccionarTara(item: { id: number; nombre: string; peso: string; icono: string }) {
    setTaraItem(item);
    setTaraEspecial(item.id === TARA_ESPECIAL.id);
  }

  function volverPaso() {
    if (step === 'tara') {
      setStep('corte');
    } else if (step === 'corte') {
      setCorte(null);
      setPeso('');
      setEditId(null);
      setStep('categoria');
    }
  }

  function handleSiguientePeso() {
    if (!corte || !peso || parseFloat(peso) <= 0) {
      setAlertTitle('Error'); setAlertMessage('Ingresa un peso válido'); setAlertVisible(true);
      return;
    }
    setAplicaTara(null);
    setTaraItem(null);
    setTaraEspecial(false);
    setTaraEspecialPeso('');
    setTaraCantidad('');
    setStep('tara');
  }

  function handleTaraNo() {
    guardarRegistro();
  }

  function guardarRegistro() {
    const pesoNum = parseFloat(peso) || 0;
    let taraData: CorteTara | undefined;
    if (taraItem && taraCantidad) {
      const pesoTaraUnidad = taraItem.id === TARA_ESPECIAL.id ? (parseFloat(taraEspecialPeso) || 0) : parsePeso(taraItem.peso);
      const cantidad = parseFloat(taraCantidad) || 0;
      taraData = {
        nombre: taraItem.nombre,
        peso: pesoTaraUnidad,
        cantidad,
      };
    }
    const pesoReal = taraData ? pesoNum - taraData.peso * taraData.cantidad : pesoNum;

    const registro: Registro = {
      id: Date.now().toString(),
      categoria: categoria!,
      corte: corte!,
      productoId: productos.find(p => p.nombre === corte)?.id,
      peso: pesoNum,
      tara: taraData,
      pesoReal,
    };

    if (editId) {
      actualizarRegistro(editId, registro);
    } else {
      agregarRegistro(registro);
    }

    resetForm();
  }

  function handleAplicarTara() {
    if (!taraItem || !taraCantidad || parseFloat(taraCantidad) <= 0) {
      setAlertTitle('Error'); setAlertMessage('Selecciona un elemento de tara y captura la cantidad'); setAlertVisible(true);
      return;
    }
    if (taraEspecial && (!taraEspecialPeso || parseFloat(taraEspecialPeso) <= 0)) {
      setAlertTitle('Error'); setAlertMessage('Especifica el peso de la tara especial'); setAlertVisible(true);
      return;
    }
    guardarRegistro();
  }

  function handleModificar(registro: Registro) {
    setCategoria(registro.categoria);
    setCorte(registro.corte);
    setPeso(registro.peso.toString());
    if (registro.tara) {
      setAplicaTara(true);
      setTaraCantidad(registro.tara.cantidad.toString());
      const itemEncontrado = taraOpciones.find(o => o.nombre === registro.tara!.nombre);
      if (itemEncontrado) {
        setTaraItem(itemEncontrado);
        setTaraEspecial(false);
      } else {
        setTaraItem(TARA_ESPECIAL);
        setTaraEspecial(true);
        setTaraEspecialPeso(registro.tara.peso.toString());
      }
    } else {
      setAplicaTara(false);
    }
    setEditId(registro.id);
    setStep('corte');
  }

  function handleEliminar(id: string) {
    eliminarRegistro(id);
    if (editId === id) resetForm();
  }

  // Kg de canal del lote según el servidor. Sin red (y fuera de un ajuste) usa lo último guardado
  async function leerLoteServidor(loteId: string, excluirProcesoId?: string): Promise<{ error: string } | SnapshotLote> {
    const [{ data: lote, error: errLote }, { data: procesos, error: errUsados }] = await Promise.all([
      supabase.from('lotes_entrada').select('cantidad_canales, pesos_canales').eq('id', loteId).abortSignal(limiteLectura()).retry(false).single(),
      supabase.from('procesos_despiece').select('id, cantidad_padre_usada, peso_padre_kg').eq('lote_id', loteId).eq('estado', 'finalizado').abortSignal(limiteLectura()).retry(false),
    ]);
    const falla = errLote ?? errUsados;
    if (falla || !lote) {
      if (esAjuste || (falla && esRechazo(falla))) return { error: falla?.message ?? 'No se pudo leer el lote de entrada.' };
      return (await cargarEstado<SnapshotLote>(claveSnapshot(loteId))) ?? { error: 'Sin conexión y no hay datos guardados de este lote.' };
    }
    const usados = (procesos ?? []).filter(u => u.id !== excluirProcesoId);
    const pesos = (lote.pesos_canales as { peso: number }[] | null) ?? [];
    const snapshot = {
      totalKg: pesos.reduce((s, p) => s + (p.peso || 0), 0),
      usadoKg: usados.reduce((s, u) => s + Number(u.peso_padre_kg), 0),
      totalPiezas: lote.cantidad_canales,
      usadoPiezas: usados.reduce((s, u) => s + Number(u.cantidad_padre_usada), 0),
    };
    if (!esAjuste) await guardarEstado(claveSnapshot(loteId), snapshot);
    return snapshot;
  }

  // Lee el pool de kg de canal del lote y lo ya consumido (finalizado o pendiente de subir).
  // excluirProcesoId: en un ajuste o corrección, ese periodo no cuenta como consumido
  async function leerCanalesLote(excluirProcesoId?: string): Promise<{ error: string } | SnapshotLote> {
    if (!loteActivo) return { error: 'No hay un lote de entrada asociado. Registra el lote antes del despiece.' };
    const r = await leerLoteServidor(loteActivo, excluirProcesoId);
    if ('error' in r) return r;
    if (r.totalKg <= 0) return { error: 'El lote no tiene el peso de los canales. Revisa el pesaje.' };
    const pendientes = await leerCola();
    return {
      ...r,
      usadoKg: r.usadoKg + kgEnCola(pendientes, loteActivo, excluirProcesoId),
      usadoPiezas: r.usadoPiezas + piezasEnCola(pendientes, loteActivo, excluirProcesoId),
    };
  }

  // Kg de cortes capturados (cada corte pesa pesoReal si existe, si no el peso bruto)
  const kgCortes = registros.reduce((s, r) => s + (r.pesoReal ?? r.peso), 0);
  const pctAprovechamiento = kgDisponibles > 0 ? Math.min(100, (kgCortes / kgDisponibles) * 100) : 0;
  const mermaKg = Math.max(0, kgDisponibles - kgCortes);

  async function handleFinalizar() {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setVerificando(true);
    const r = await leerCanalesLote(ajusteId ?? corregirId);
    ocupadoRef.current = false;
    setVerificando(false);
    if ('error' in r) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('No se pudo finalizar el despiece'); setAlertMessage(r.error); setAlertVisible(true);
      return;
    }
    const restantesKg = r.totalKg - r.usadoKg;
    if (restantesKg <= 0.001) {
      setAlertTitle('Lote completo'); setAlertMessage('Todo el canal de este lote ya fue despiezado.'); setAlertVisible(true);
      return;
    }
    setKgDisponibles(restantesKg);
    setPiezasDisponibles(Math.max(0, r.totalPiezas - r.usadoPiezas));
    setKgPorPieza(r.totalKg / r.totalPiezas);
    setCerrarLote(false);
    setShowFinalizarModal(true);
  }

  // consumoKg = kg de canal que consume el despiece: los kg de cortes, o todo lo restante si se cierra el lote.
  // pendiente = quedó en el dispositivo y se subirá cuando haya conexión
  async function guardarDespieceEnBD(consumoKg: number, piezas: number): Promise<{ error: string } | { pendiente: boolean }> {
    if (registros.some(r => !r.productoId)) return { error: 'Un corte no tiene producto asociado en el catálogo.' };
    if (!userId) return { error: 'Tu sesión no es válida. Vuelve a iniciar sesión.' };

    const lectura = await leerCanalesLote(ajusteId ?? corregirId);
    if ('error' in lectura) return lectura;
    const kgRestantes = lectura.totalKg - lectura.usadoKg;
    if (kgCortes > kgRestantes + 0.001) {
      return { error: `Los cortes (${kgCortes.toFixed(3)} kg) superan los kg de canal disponibles (${kgRestantes.toFixed(3)} kg).` };
    }
    if (consumoKg <= 0) return { error: 'Captura cortes con peso antes de finalizar.' };

    // Ajuste: la función del servidor revierte el periodo anterior y vuelve a validar y finalizar
    if (esAjuste) {
      const { error } = await supabase.rpc('fn_ajustar_despiece', {
        p_proceso_id: ajusteId,
        p_cortes: aCortes(registros),
        p_consumo_kg: consumoKg,
        p_piezas: piezas,
        p_motivo: motivo.trim(),
      });
      return error ? { error: error.message } : { pendiente: false };
    }

    // Con o sin red: primero a la cola del dispositivo y de ahí al servidor
    const id = corregirId ?? nuevoId();
    try {
      const usuarioNombre = (await getPerfil())?.nombre_completo;
      await guardarPendiente({ id, usuarioNombre, usuarioId: userId, loteId: loteActivo!, consumoKg, piezas, registros, finalizadoAt: new Date().toISOString() });
    } catch {
      return { error: 'No se pudo guardar el despiece en el dispositivo.' };
    }
    // Ya está a salvo en la cola: se limpia la captura para que no se pueda enviar dos veces
    resetRegistros();
    await sincronizarCola();
    const enCola = (await leerCola()).find(p => p.id === id);
    if (enCola?.rechazo) {
      // Con red se comporta como siempre: los cortes siguen en pantalla. Una corrección se queda en la cola
      if (!corregirId) await quitarPendiente(id);
      registros.forEach(agregarRegistro);
      return { error: enCola.rechazo };
    }
    return { pendiente: !!enCola };
  }

  async function confirmarFinalizar() {
    // Sin cerrar, el despiece consume kg de cortes; cerrando, consume todo el canal restante (la diferencia es merma)
    const consumoKg = cerrarLote ? kgDisponibles : kgCortes;
    // Piezas enteras: en periodos intermedios se redondea y nunca se pasa de lo disponible; al cerrar se descuenta lo que quede
    const piezas = cerrarLote ? piezasDisponibles : Math.min(piezasDisponibles, Math.round(kgCortes / kgPorPieza));
    if (esAjuste && motivo.trim() === '') {
      setAlertTitle('Falta el motivo'); setAlertMessage('Indica el motivo del ajuste.'); setAlertVisible(true);
      return;
    }
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setShowFinalizarModal(false);
    setGuardando(true);
    const resultado = await guardarDespieceEnBD(consumoKg, piezas);
    if ('error' in resultado) {
      ocupadoRef.current = false;
      setGuardando(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('No se pudo finalizar el despiece'); setAlertMessage(resultado.error); setAlertVisible(true);
      return;
    }
    const aviso = resultado.pendiente ? ' Pendiente de subir: se enviará cuando haya conexión.' : '';
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    resetRegistros();
    if (esAjuste) {
      setAlertTitle('Ajuste guardado'); setAlertMessage('El periodo se ajustó y el cambio quedó registrado en la bitácora.'); setAlertVisible(true);
      router.back();
      return;
    }
    const quedanKg = kgDisponibles - consumoKg;
    if (!cerrarLote && quedanKg > 0.001) {
      // Queda pendiente: el lote sigue disponible para otro despiece
      if (loteActivo === loteEntradaId) setDespieceCompletado(false);
      setAlertTitle('Despiece guardado'); setAlertMessage(`Quedan ${quedanKg.toFixed(3)} kg de canal por despiezar en este lote.${aviso}`); setAlertVisible(true);
      // back, no replace: replace apilaba /entradas otra vez y obligaba a varios clics para regresar
      if (resultado.pendiente) alCerrarRef.current = () => router.back();
      else router.back();
    } else {
      if (loteActivo === loteEntradaId) completarDespiece();
      setAlertTitle(resultado.pendiente ? 'Despiece guardado' : 'Enviado'); setAlertMessage(resultado.pendiente ? aviso.trim() : 'Despiece enviado correctamente'); setAlertVisible(true);
      if (resultado.pendiente) alCerrarRef.current = () => router.replace('/');
      else router.replace('/');
    }
  }

  // Botón volver: en web va en la fila de pasos; en móvil va en la línea del título de cada paso
  function renderVolver() {
    const size = isWeb ? 36 : 48;
    return (
      <TouchableOpacity
        accessibilityLabel="Volver al paso anterior"
        style={[styles.volverBtn, { marginBottom: 0, width: size, height: size, borderRadius: size / 2, borderColor: colors.accent + '44', backgroundColor: colors.accent + '15' }]}
        onPress={volverPaso}
      >
        <MaterialCommunityIcons name="arrow-left" size={24} color={colors.accent} />
      </TouchableOpacity>
    );
  }

  function renderTituloPaso(texto: string) {
    if (isWeb) return <Text style={[styles.stepTitle, { color: colors.text }]}>{texto}</Text>;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
        {renderVolver()}
        <Text style={[styles.stepTitle, { color: colors.text, flex: 1, marginBottom: 0 }]}>{texto}</Text>
        <View style={{ width: 48 }} />
      </View>
    );
  }

  function renderPasoNumero(num: number, label: string) {
    const activo = ordenPasos[step] === num;
    const pasado = ordenPasos[step] > num;
    return (
      <View style={[styles.paso, { backgroundColor: activo ? colors.accent : (pasado ? colors.accent + '33' : colors.card), borderColor: activo ? colors.accent : colors.accent + '44' }]}>
        <Text style={[styles.pasoNum, { color: activo ? colors.onAccent : colors.text }]}>{num}</Text>
        <Text style={[styles.pasoLabel, { color: activo ? colors.onAccent : colors.text, fontWeight: activo ? '600' : '400' }]}>{label}</Text>
      </View>
    );
  }

  function renderRegistros() {
    return (
      <View style={[styles.registrosCard, { backgroundColor: colors.card, width: '100%', flex: isWeb ? 1 : undefined }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Registros capturados{registros.length > 0 ? ` (${registros.length})` : ''}
        </Text>
        {registros.length === 0 && (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 32 }}>
            <MaterialCommunityIcons name="clipboard-text-outline" size={48} color={colors.accent + '66'} />
            <Text style={{ color: colors.muted, fontSize: fuentes.small, marginTop: 8 }}>Captura un registro</Text>
          </View>
        )}
        {registros.map(r => (
          <View key={r.id} style={[styles.registroRow, { borderColor: colors.accent + '44' }]}>
            <View style={styles.registroInfo}>
              <Text style={[styles.registroCorte, { color: colors.text }]}>{r.corte}</Text>
              <Text style={[styles.registroDetalle, { color: colors.text + '99' }]}>
                {r.categoria} · {r.peso}kg{r.tara ? ` · Tara: ${r.tara.nombre} x${r.tara.cantidad}` : ''}
                {r.pesoReal !== r.peso ? ` · Real: ${r.pesoReal.toFixed(3)}kg` : ''}
              </Text>
            </View>
            <View style={styles.registroAcciones}>
              <TouchableOpacity accessibilityLabel="Modificar registro" style={[styles.accionBtn, { backgroundColor: colors.accent + '22' }]} onPress={() => handleModificar(r)}>
                <MaterialCommunityIcons name="pencil" size={16} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity accessibilityLabel="Eliminar registro" style={[styles.accionBtn, { backgroundColor: '#e74c3c22' }]} onPress={() => handleEliminar(r.id)}>
                <MaterialCommunityIcons name="delete" size={16} color="#e74c3c" />
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>
    );
  }

  if (pendienteLote) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <Header showBack />
        <Text style={{ color: colors.text, textAlign: 'center', padding: 24, fontSize: fuentes.body }}>
          Este lote tiene un despiece pendiente de subir.
        </Text>
      </View>
    );
  }

  // Captura cerrada: no se muestra formulario ni finalizar; solo regresar (el aviso ya se mostró)
  if (loteCerrado) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <Header showBack />
        <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => { setAlertVisible(false); router.back(); }} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack onBackPress={() => { if (esAjuste || corregirId) resetRegistros(); else setDespieceConDatos(registros.length > 0); router.back(); }} />

      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.pageTitle, { color: colors.text, fontSize: titleSize }]}>Despiece</Text>
        <Image source={require('../../assets/images/entradas/cerdo cortes.jpg')} style={styles.cardImage} contentFit="contain" />
        <View style={{ flexDirection: isWeb ? 'row' : 'column', alignItems: isWeb ? 'stretch' : 'center', justifyContent: 'center', gap: 24, width: '100%' }}>
        <View style={{ width: cardWidth, maxWidth: '100%' }}>
        <View style={[styles.mainCard, { backgroundColor: colors.card, width: '100%', padding: cardPadding, minHeight: isWeb ? 560 : 460 }]}>
          {esAjuste && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12, marginBottom: 16, backgroundColor: colors.accent + '15' }}>
              <MaterialCommunityIcons name="pencil-outline" size={18} color={colors.accent} />
              <Text style={{ color: colors.text, fontSize: fuentes.small, flex: 1 }}>
                Ajuste de periodo: los cambios reemplazan el registro anterior y quedan en la bitácora.
              </Text>
            </View>
          )}
          {/* Fila de pasos con el botón volver a la izquierda; los pasos quedan centrados con o sin botón */}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 24 }}>
            <View style={{ width: isWeb ? 56 : 48, alignItems: 'center', justifyContent: 'center' }}>
              {isWeb && step !== 'categoria' && renderVolver()}
            </View>
            <View style={[styles.pasosRow, { flex: 1, marginBottom: 0 }]}>
              {renderPasoNumero(1, 'Categoría')}
              <View style={[styles.pasoLinea, { borderColor: colors.accent + '44', flex: 1, minWidth: 8, maxWidth: pasoLineWidth }]} />
              {renderPasoNumero(2, 'Corte y peso')}
              <View style={[styles.pasoLinea, { borderColor: colors.accent + '44', flex: 1, minWidth: 8, maxWidth: pasoLineWidth }]} />
              {renderPasoNumero(3, 'Tara')}
            </View>
            <View style={{ width: isWeb ? 56 : 48 }} />
          </View>

          {step === 'categoria' && (
            <View style={[styles.stepContent, { alignItems: 'center', justifyContent: isWeb ? 'center' : 'flex-start', width: '100%', flex: 1 }]}>
              <Text style={[styles.stepTitle, { color: colors.text }]}>Selecciona una categoría</Text>
              {cargandoProductos ? (
                <SkeletonList count={3} height={56} />
              ) : categorias.length === 0 ? (
                <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: fuentes.small }}>
                  No hay subcategorías disponibles.
                </Text>
              ) : (
                <View style={[styles.categoriasGrid, { width: '100%' }]}>
                  {categorias.map(cat => (
                    <TouchableOpacity
                      key={cat}
                      style={[styles.categoriaCard, { backgroundColor: cat === categoria ? colors.accent : colors.accent + '15', borderColor: cat === categoria ? colors.accent : 'transparent', width: catItemWidth }]}
                      onPress={() => handleSelectCategoria(cat)}
                    >
                      <MaterialCommunityIcons name={iconoSubcategoria(cat) as any} size={28} color={cat === categoria ? colors.onAccent : colors.accent} />
                      <Text style={[styles.categoriaText, { color: cat === categoria ? colors.onAccent : colors.text }]}>{cat}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}

          {step === 'corte' && (
            <View style={styles.stepContent}>
              {renderTituloPaso(`${editId ? 'Modificar' : 'Nuevo'} registro`)}
              {categoria && (
                <View style={styles.categoriaBadge}>
                  <Text style={{ color: colors.accent, fontWeight: '600', fontSize: fuentes.small }}>{categoria}</Text>
                </View>
              )}
              <Text style={[styles.sectionLabel, { color: colors.text + 'aa' }]}>Selecciona el corte</Text>
              {cargandoProductos ? (
                <SkeletonList count={3} height={56} />
              ) : cortes.length === 0 ? (
                <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12, fontSize: fuentes.small }}>
                  No hay productos registrados en esta categoría.
                </Text>
              ) : (
                <View style={styles.cortesGrid}>
                  {cortes.map(c => (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.corteCard, { backgroundColor: c.nombre === corte ? colors.accent : colors.accent + '10', borderColor: c.nombre === corte ? colors.accent : 'transparent', width: corteItemWidth }]}
                      onPress={() => handleSelectCorte(c.nombre)}
                    >
                      <MaterialCommunityIcons name="food-steak" size={24} color={c.nombre === corte ? colors.onAccent : colors.accent} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.corteCodigo, { color: c.nombre === corte ? colors.onAccent : colors.muted }]}>{c.codigo}</Text>
                        <Text style={[styles.corteName, { color: c.nombre === corte ? colors.onAccent : colors.text }]}>{c.nombre}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {corte && (
                <View style={styles.pesoContainer}>
                  <Text style={[styles.sectionLabel, { color: colors.text + 'aa' }]}>Peso del corte (kg)</Text>
                  <TextInput
                    style={[styles.pesoInput, { borderColor: colors.accent, color: colors.text }]}
                    placeholder="0.000"
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    value={peso}
                    onChangeText={t => setPeso(t.replace(/[^0-9.]/g, ''))}
                  />
                  <View style={styles.stepButtons}>
                    <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.accent }]} onPress={resetForm}>
                      <Text style={[styles.secondaryBtnText, { color: colors.accent }]}>Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: colors.accent, opacity: peso && parseFloat(peso) > 0 ? 1 : 0.5 }]} onPress={handleSiguientePeso} disabled={!peso || parseFloat(peso) <= 0}>
                      <Text style={styles.primaryBtnText}>Siguiente</Text>
                      <MaterialCommunityIcons name="arrow-right" size={18} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {step === 'tara' && (
            <View style={styles.stepContent}>
              {renderTituloPaso('¿Aplicar tara?')}
              <View style={styles.categoriaBadge}>
                <Text style={{ color: colors.accent, fontWeight: '600', fontSize: fuentes.small }}>{categoria} · {corte} · {peso}kg</Text>
              </View>
              {aplicaTara === null ? (
                <View style={styles.taraButtons}>
                  <TouchableOpacity style={[styles.taraChoiceBtn, { backgroundColor: colors.success, marginRight: 12 }]} onPress={() => setAplicaTara(true)}>
                    <MaterialCommunityIcons name="check" size={24} color="#fff" />
                    <Text style={styles.taraChoiceText}>Sí</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.taraChoiceBtn, { backgroundColor: colors.danger }]} onPress={handleTaraNo}>
                    <MaterialCommunityIcons name="close" size={24} color="#fff" />
                    <Text style={styles.taraChoiceText}>No</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.taraPanel}>
                  <Text style={[styles.sectionLabel, { color: colors.text + 'aa' }]}>Selecciona el elemento de tara</Text>
                  <View style={styles.taraGrid}>
                    {taraOpciones.map(item => (
                      <TouchableOpacity
                        key={item.id}
                        style={[styles.taraItemCard, { borderColor: taraItem?.id === item.id ? colors.accent : colors.accent + '33', backgroundColor: taraItem?.id === item.id ? colors.accent + '15' : 'transparent' }]}
                        onPress={() => seleccionarTara(item)}
                      >
                        <MaterialCommunityIcons name={item.icono as any} size={26} color={taraItem?.id === item.id ? colors.accent : colors.text + '99'} />
                        <Text style={[styles.taraItemName, { color: colors.text }]}>{item.nombre}</Text>
                        <Text style={[styles.taraItemPeso, { color: colors.accent }]}>{item.peso}</Text>
                      </TouchableOpacity>
                    ))}
                    <TouchableOpacity
                      style={[styles.taraItemCard, { borderColor: taraItem?.id === TARA_ESPECIAL.id ? colors.accent : colors.accent + '33', backgroundColor: taraItem?.id === TARA_ESPECIAL.id ? colors.accent + '15' : 'transparent' }]}
                      onPress={() => seleccionarTara(TARA_ESPECIAL)}
                    >
                      <MaterialCommunityIcons name={TARA_ESPECIAL.icono as any} size={26} color={taraItem?.id === TARA_ESPECIAL.id ? colors.accent : colors.text + '99'} />
                      <Text style={[styles.taraItemName, { color: colors.text }]}>{TARA_ESPECIAL.nombre}</Text>
                      <Text style={[styles.taraItemPeso, { color: colors.accent }]}>Peso personalizado</Text>
                    </TouchableOpacity>
                  </View>
                  {taraEspecial && (
                    <>
                      <Text style={[styles.sectionLabel, { color: colors.text + 'aa', marginTop: 12 }]}>Peso de la tara (kg)</Text>
                      <TextInput
                        style={[styles.pesoInput, { borderColor: colors.accent, color: colors.text }]}
                        placeholder="0.000"
                        placeholderTextColor={colors.muted}
                        keyboardType="decimal-pad"
                        value={taraEspecialPeso}
                        onChangeText={t => setTaraEspecialPeso(t.replace(/[^0-9.]/g, ''))}
                      />
                    </>
                  )}
                  <Text style={[styles.sectionLabel, { color: colors.text + 'aa', marginTop: 12 }]}>Cantidad</Text>
                  <TextInput
                    style={[styles.pesoInput, { borderColor: colors.accent, color: colors.text }]}
                    placeholder="0"
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    value={taraCantidad}
                    onChangeText={t => setTaraCantidad(t.replace(/[^0-9.]/g, ''))}
                  />
                  <View style={styles.stepButtons}>
                    <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.accent }]} onPress={handleTaraNo}>
                      <Text style={[styles.secondaryBtnText, { color: colors.accent }]}>Sin tara</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: colors.accent, opacity: taraItem && taraCantidad && (!taraEspecial || parseFloat(taraEspecialPeso) > 0) ? 1 : 0.5 }]}
                      onPress={handleAplicarTara}
                      disabled={!taraItem || !taraCantidad || (taraEspecial && !(parseFloat(taraEspecialPeso) > 0))}
                    >
                      <Text style={styles.primaryBtnText}>Guardar</Text>
                      <MaterialCommunityIcons name="check" size={18} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}
        </View>

        {!isWeb && renderRegistros()}
        </View>
        {isWeb && <View style={{ width: registrosWidth, alignSelf: 'stretch' }}>{renderRegistros()}</View>}
        </View>
        <View style={{ width: isWeb ? cardWidth + 24 + registrosWidth : cardWidth, alignSelf: 'center' }}>
        <TouchableOpacity
          style={[styles.finalizarBtn, { backgroundColor: puedeFinalizar ? colors.accent : colors.muted }]}
          onPress={puedeFinalizar ? handleFinalizar : undefined}
        >
          <MaterialCommunityIcons name="check-circle" size={22} color="#fff" />
          <Text style={styles.finalizarBtnText}>
            {puedeFinalizar ? `Finalizar Despiece (${registros.length} registros)` : 'Captura al menos un corte'}
          </Text>
        </TouchableOpacity>
        </View>

      </ScrollView>

      {showFinalizarModal && (
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card, width: isMobile ? width * 0.9 : isTablet ? 500 : 600 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent + '1F', alignItems: 'center', justifyContent: 'center' }}>
                <MaterialCommunityIcons name="knife" size={24} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text, marginBottom: 2 }]}>Finalizar despiece</Text>
                <Text style={{ color: colors.muted, fontSize: fuentes.small }}>{registros.length} cortes listos para enviar</Text>
              </View>
            </View>

            {/* Resumen en tarjetas */}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {[
                { label: 'Kg de cortes', valor: kgCortes, color: colors.accent },
                { label: 'Kg de canal', valor: kgDisponibles, color: colors.text },
              ].map(c => (
                <View key={c.label} style={{ flex: 1, borderRadius: 14, padding: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.accent + '33' }}>
                  <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>{c.label}</Text>
                  <Text style={{ color: c.color, fontSize: fuentes.heading, fontWeight: '700' }}>{c.valor.toFixed(2)} kg</Text>
                </View>
              ))}
            </View>

            {/* Barra de aprovechamiento */}
            <View style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>Aprovechamiento del canal</Text>
                <Text style={{ color: colors.text, fontSize: fuentes.caption, fontWeight: '600' }}>{pctAprovechamiento.toFixed(1)}%</Text>
              </View>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.accent + '22', overflow: 'hidden' }}>
                <View style={{ width: `${pctAprovechamiento}%`, height: '100%', borderRadius: 5, backgroundColor: colors.accent }} />
              </View>
            </View>

            {/* Cerrar lote */}
            <TouchableOpacity
              onPress={() => setCerrarLote(!cerrarLote)}
              activeOpacity={0.8}
              style={{
                flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 12, borderRadius: 14,
                borderWidth: 1, borderColor: cerrarLote ? colors.accent : colors.accent + '33',
                backgroundColor: cerrarLote ? colors.accent + '14' : 'transparent',
              }}
            >
              <MaterialCommunityIcons name={cerrarLote ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: fuentes.small, fontWeight: '600' }}>Cerrar lote</Text>
                <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>
                  {cerrarLote
                    ? `El canal restante (${mermaKg.toFixed(2)} kg) se registra como merma`
                    : 'Queda pendiente el canal que no se convirtió en cortes'}
                </Text>
              </View>
            </TouchableOpacity>

            {esAjuste && (
              <View style={{ marginTop: 14 }}>
                <Text style={{ color: colors.text, fontSize: fuentes.small, marginBottom: 6 }}>Motivo del ajuste</Text>
                <TextInput
                  value={motivo}
                  onChangeText={setMotivo}
                  placeholder="Ej. error de captura de peso"
                  placeholderTextColor={colors.muted}
                  style={{ borderWidth: 1, borderColor: colors.accent, borderRadius: 12, height: 46, paddingHorizontal: 14, color: colors.text, fontSize: fuentes.body }}
                />
              </View>
            )}
            <Text style={{ color: colors.muted, fontSize: fuentes.caption, textAlign: 'center', marginTop: 14 }}>
              ¿Los datos capturados son correctos?
            </Text>
            <View style={[styles.modalButtons, { marginTop: 20 }]}>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnCancel]} onPress={() => setShowFinalizarModal(false)}>
                <Text style={[styles.modalBtnText, { color: colors.muted }]}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.modalBtnConfirm, { backgroundColor: colors.accent }]} onPress={confirmarFinalizar}>
                <Text style={[styles.modalBtnText, { color: colors.onAccent }]}>Confirmar y enviar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => {
        setAlertVisible(false);
        const salir = alCerrarRef.current;
        if (salir) { alCerrarRef.current = null; salir(); return; }
        setGuardando(false); ocupadoRef.current = false;
        if (loteCerrado) router.back();
      }} />
      {/* Bloquea la pantalla (y el botón atrás de Android) mientras se verifica o guarda */}
      <AppModal visible={(verificando || guardando) && !alertVisible && !showFinalizarModal}>
        <Text style={{ color: colors.text, fontSize: fuentes.bodyLg, textAlign: 'center' }}>
          {guardando ? 'Guardando...' : 'Verificando...'}
        </Text>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  pageTitle: { fontWeight: 'bold', textAlign: 'center', marginBottom: 16 },
  cardImage: {
    width: 260,
    height: 160,
    alignSelf: 'center',
    marginBottom: 16,
    borderRadius: 12,
  },
  volverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    justifyContent: 'center',
    width: 48,
    height: 48,
    borderWidth: 1,
    borderRadius: 24,
    marginBottom: 16,
  },
  scrollView: { flex: 1 },
  // flex-start + altura mínima: la tarjeta no se recentra ni cambia de tamaño al pasar de paso
  scrollContent: { flexGrow: 1, justifyContent: 'flex-start', alignItems: 'center', paddingBottom: 40, paddingHorizontal: 16, paddingTop: 24 },
  mainCard: { borderRadius: 20, padding: 24, marginBottom: 16, minHeight: 460, elevation: 4, boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2)' },
  pasosRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  paso: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 2 },
  pasoNum: { fontSize: fuentes.small, fontWeight: 'bold', marginRight: 6 },
  pasoLabel: { fontSize: fuentes.small },
  pasoLinea: { width: 40, borderBottomWidth: 2, marginHorizontal: 8 },
  stepContent: { },
  stepTitle: { fontSize: fuentes.title, fontWeight: 'bold', marginBottom: 16, textAlign: 'center' },
  sectionLabel: { fontSize: fuentes.small, fontWeight: '500', marginBottom: 8 },
  categoriasGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  categoriaCard: {
    paddingVertical: 20, paddingHorizontal: 16, borderRadius: 14,
    alignItems: 'center', borderWidth: 2, marginBottom: 4,
  },
  categoriaText: { fontSize: fuentes.small, fontWeight: '600', marginTop: 8, textAlign: 'center' },
  categoriaBadge: {
    alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 6,
    borderRadius: 20, marginBottom: 16,
  },
  cortesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  corteCard: {
    paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12,
    alignItems: 'center', borderWidth: 2, flexDirection: 'row', gap: 10,
  },
  corteName: { fontSize: fuentes.small, fontWeight: '600' },
  corteCodigo: { fontSize: fuentes.caption, fontWeight: '700' },
  pesoContainer: { marginTop: 16 },
  pesoInput: {
    width: '100%', height: 50, borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 16, fontSize: fuentes.title, fontWeight: 'bold', textAlign: 'center',
    marginBottom: 12,
  },
  stepButtons: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end' },
  secondaryBtn: { paddingVertical: 12, paddingHorizontal: 20, borderRadius: 12, borderWidth: 2 },
  secondaryBtnText: { fontSize: fuentes.body, fontWeight: '600' },
  primaryBtn: { paddingVertical: 12, paddingHorizontal: 20, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  primaryBtnText: { color: '#fff', fontSize: fuentes.body, fontWeight: '600' },
  taraButtons: { flexDirection: 'row', justifyContent: 'center', marginTop: 20 },
  taraChoiceBtn: { width: 120, paddingVertical: 20, borderRadius: 16, alignItems: 'center' },
  taraChoiceText: { color: '#fff', fontSize: fuentes.heading, fontWeight: 'bold', marginTop: 4 },
  taraPanel: { marginTop: 12 },
  taraGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  taraItemCard: {
    width: '22%',
    aspectRatio: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    gap: 4,
  },
  taraItemName: { fontSize: fuentes.caption, fontWeight: '600', textAlign: 'center' },
  taraItemPeso: { fontSize: fuentes.caption, fontWeight: '600', textAlign: 'center' },
  registrosCard: { borderRadius: 20, padding: 20, marginBottom: 16, elevation: 2, boxShadow: '0 1px 3px rgba(0, 0, 0, 0.15)' },
  sectionTitle: { fontSize: fuentes.bodyLg, fontWeight: 'bold', marginBottom: 12 },
  registroRow: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, paddingVertical: 10 },
  registroInfo: { flex: 1 },
  registroCorte: { fontSize: fuentes.body, fontWeight: '600' },
  registroDetalle: { fontSize: fuentes.caption, marginTop: 2 },
  registroAcciones: { flexDirection: 'row', gap: 8 },
  accionBtn: { width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center' },
  finalizarBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 16, paddingHorizontal: 24, borderRadius: 14, gap: 8, width: '100%' },
  finalizarBtnText: { color: '#fff', fontSize: fuentes.bodyLg, fontWeight: 'bold' },
  modalOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { borderRadius: 20, padding: 24, maxHeight: '80%' },
  modalTitle: { fontSize: fuentes.title, fontWeight: 'bold', marginBottom: 8 },
  modalSubtitle: { fontSize: fuentes.small, marginBottom: 16 },
  modalButtons: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
  modalBtn: { paddingVertical: 12, paddingHorizontal: 24, borderRadius: 12 },
  modalBtnCancel: { borderWidth: 1, borderColor: '#ddd' },
  modalBtnConfirm: {},
  modalBtnText: { fontSize: fuentes.body, fontWeight: '600' },
});
