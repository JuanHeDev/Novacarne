import { useBreakpoint } from '../../hooks/useBreakpoint';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { ScrollView, StatusBar, Text, TouchableOpacity, View } from 'react-native';
import AlertModal from '../../components/AlertModal';
import Header from '../../components/Header';
import CampoFecha from '../../components/ui/CampoFecha';
import { SkeletonList } from '../../components/ui/Skeleton';
import ConfirmarModificacionModal from '../../components/lotes/ConfirmarModificacionModal';
import EditarCanalesModal from '../../components/lotes/EditarCanalesModal';
import EntradaCard from '../../components/lotes/EntradaCard';
import PreliminarCard from '../../components/lotes/PreliminarCard';
import ProgresoCanales from '../../components/lotes/ProgresoCanales';
import { LoteEntrada, PesoEditable, Preliminar, formatNum } from '../../components/lotes/helpers';
import { styles } from '../../components/lotes/styles';
import { useTheme } from '../../contexts/ThemeContext';
import { getPerfil } from '../../lib/perfil';
import { exportarPeriodoExcel, exportarPeriodoPDF, exportarPreliminarExcel } from '../../lib/reportes';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';

export default function ConsultaLotes() {
  const router = useRouter();
  const { width, isWeb, isTablet } = useBreakpoint();
  const { isDark, colors } = useTheme();

  const [preliminares, setPreliminares] = useState<Preliminar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [seleccionado, setSeleccionado] = useState<Preliminar | null>(null);
  const [generandoReporte, setGenerandoReporte] = useState(false);

  // Filtros en AAAA-MM-DD (vacío = sin filtro)
  const [filtroDia, setFiltroDia] = useState('');
  const [filtroDesde, setFiltroDesde] = useState('');
  const [filtroHasta, setFiltroHasta] = useState('');
  // Reporte por periodo (Excel/PDF): independiente de los filtros de la lista
  const [repDesde, setRepDesde] = useState('');
  const [repHasta, setRepHasta] = useState('');
  const [generandoPeriodo, setGenerandoPeriodo] = useState<'excel' | 'pdf' | null>(null);
  const [esCajero, setEsCajero] = useState(false);
  const [esAdmin, setEsAdmin] = useState(false);
  const [entradasSucursal, setEntradasSucursal] = useState<LoteEntrada[]>([]);
  const hayFiltro = !!(filtroDia || filtroDesde || filtroHasta);
  const pagBtn = { width: 40, height: 40, borderWidth: 1, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const };
  const enFiltro = (iso: string) => {
    const d = new Date(iso);
    const f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (filtroDia) return f === filtroDia;
    if (filtroDesde && f < filtroDesde) return false;
    if (filtroHasta && f > filtroHasta) return false;
    return true;
  };
  const preliminaresFiltrados = preliminares.filter(p => enFiltro(p.fecha_compra));
  // Cajero: lista plana de lotes de entrada de su sucursal (sin nivel preliminar)
  const entradasFiltradas = entradasSucursal.filter(e => enFiltro(e.fecha_recepcion));
  // Paginado: 10 lotes por página
  const POR_PAGINA = 10;
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil((esCajero ? entradasFiltradas.length : preliminaresFiltrados.length) / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  useEffect(() => { setPagina(1); }, [filtroDia, filtroDesde, filtroHasta]);

  const [entradas, setEntradas] = useState<LoteEntrada[]>([]);
  const [cargandoEntradas, setCargandoEntradas] = useState(false);

  const [canalesPorPreliminar, setCanalesPorPreliminar] = useState<Record<string, number>>({});

  const [editEntrada, setEditEntrada] = useState<LoteEntrada | null>(null);
  const [editPesos, setEditPesos] = useState<PesoEditable[]>([]);
  const [pesosOriginales, setPesosOriginales] = useState<PesoEditable[]>([]);
  const [editMode, setEditMode] = useState(false);
  const [showEditarCanales, setShowEditarCanales] = useState(false);
  const [cargandoPesos, setCargandoPesos] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [guardandoCambios, setGuardandoCambios] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  const cardWidth = isWeb ? 700 : isTablet ? 600 : width * 0.92;

  // ids: lotes preliminares visibles para la sucursal (null = administrador, ve todos)
  const fetchPreliminares = async (ids: string[] | null) => {
    setCargando(true);
    if (ids && ids.length === 0) {
      setPreliminares([]);
      setCargando(false);
      return;
    }
    let consulta = supabase
      .from('preliminar_lote')
      .select('*')
      .is('deleted_at', null);
    if (ids) consulta = consulta.in('id', ids);
    const { data, error } = await consulta.order('fecha_compra', { ascending: false });
    if (!error && data) setPreliminares(data);
    else if (error) console.error('Error fetching preliminar_lote:', JSON.stringify(error, null, 2));
    setCargando(false);
  };

  // Reporte de lotes de entrada por periodo (Excel o PDF)
  const descargarReportePeriodo = async (formato: 'excel' | 'pdf') => {
    setGenerandoPeriodo(formato);
    try {
      if (formato === 'excel') await exportarPeriodoExcel(repDesde, repHasta);
      else await exportarPeriodoPDF(repDesde, repHasta);
    } catch (err) {
      setAlertTitle('No se pudo generar el reporte'); setAlertMessage(err instanceof Error ? err.message : String(err)); setAlertVisible(true);
    } finally {
      setGenerandoPeriodo(null);
    }
  };

  // Excel del lote preliminar: movimientos de todos sus lotes de entrada y resumen por sucursal (lotes visibles en pantalla)
  const descargarReportePreliminar = async () => {
    if (!seleccionado) return;
    setGenerandoReporte(true);
    try {
      await exportarPreliminarExcel(seleccionado, entradas);
    } catch (err) {
      setAlertTitle('No se pudo generar el Excel'); setAlertMessage(String(err)); setAlertVisible(true);
    } finally {
      setGenerandoReporte(false);
    }
  };

  const fetchEntradas = async (preliminarId: string) => {
    setCargandoEntradas(true);
    let consulta = supabase
      .from('lotes_entrada')
      .select('*, sucursales(nombre)')
      .eq('preliminar_lote_id', preliminarId);
    const perfil = await getPerfil();
    if (perfil && perfil.rol !== 'administrador') consulta = consulta.eq('sucursal_id', perfil.sucursal_id);
    const { data, error } = await consulta.order('fecha_recepcion', { ascending: false });
    if (!error && data) setEntradas(data);
    else if (error) console.error('Error fetching lotes_entrada:', JSON.stringify(error, null, 2));
    setCargandoEntradas(false);
  };

  const fetchCanalesPorPreliminar = async () => {
    let consulta = supabase
      .from('lotes_entrada')
      .select('preliminar_lote_id, cantidad_canales');
    const perfil = await getPerfil();
    if (perfil && perfil.rol !== 'administrador') consulta = consulta.eq('sucursal_id', perfil.sucursal_id);
    const { data, error } = await consulta;
    if (error) {
      console.error('Error fetching lotes_entrada (conteo):', JSON.stringify(error, null, 2));
      return {};
    }
    const mapa: Record<string, number> = {};
    (data || []).forEach(le => {
      const k = le.preliminar_lote_id;
      if (k) mapa[k] = (mapa[k] || 0) + (le.cantidad_canales ?? 0);
    });
    setCanalesPorPreliminar(mapa);
    return mapa;
  };

  const handleSeleccionar = (p: Preliminar) => {
    setSeleccionado(p);
    fetchEntradas(p.id);
  };

  const handleVolver = () => {
    setSeleccionado(null);
    setEntradas([]);
    fetchCanalesPorPreliminar();
  };

  const openEditarCanales = async (e: LoteEntrada) => {
    setEditEntrada(e);
    setEditPesos([]);
    setEditMode(false);
    setShowEditarCanales(true);
    setCargandoPesos(true);

    const { data, error } = await supabase
      .from('lotes_entrada')
      .select('pesos_canales')
      .eq('id', e.id)
      .single();

    setCargandoPesos(false);
    if (error) {
      console.error('Error fetching pesos_canales:', JSON.stringify(error, null, 2));
      setAlertTitle('Error al cargar');
      setAlertMessage('No se pudieron cargar los canales del lote.');
      setAlertVisible(true);
      return;
    }

    const pesos = (data?.pesos_canales as { num_canal: number; peso: number }[] | null) ?? [];
    const pesosIniciales = pesos.map(p => ({ num_canal: p.num_canal, peso: String(p.peso) }));
    setEditPesos(pesosIniciales);
    setPesosOriginales(pesosIniciales);
  };

  const actualizarPeso = (numCanal: number, peso: string) => {
    setEditPesos(prev => prev.map(p => p.num_canal === numCanal ? { ...p, peso } : p));
  };

  const handleModificar = () => {
    setEditMode(true);
  };

  const handleCancelarEdicion = () => {
    setEditPesos(pesosOriginales);
    setEditMode(false);
  };

  const handleGuardarCanales = () => {
    setShowEditarCanales(false);
    setShowConfirmModal(true);
  };

  const confirmarGuardarCanales = async () => {
    if (!editEntrada || guardandoCambios) return;
    setGuardandoCambios(true);

    const pesos = editPesos
      .map(p => ({ num_canal: p.num_canal, peso: parseFloat(p.peso) }))
      .filter(p => !isNaN(p.peso) && p.peso > 0);

    const { error } = await supabase.rpc('fn_editar_canales_lote', {
      p_lote_id: editEntrada.id,
      p_pesos: pesos,
    });

    setGuardandoCambios(false);
    setShowConfirmModal(false);

    if (error) {
      console.error('UPDATE error:', JSON.stringify(error, null, 2));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlertTitle('Error al modificar');
      setAlertMessage(error.message);
      setAlertVisible(true);
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setAlertTitle('Lote modificado');
    setAlertMessage('Los canales del lote fueron actualizados.');
    setAlertVisible(true);
    if (seleccionado) fetchEntradas(seleccionado.id);
    fetchCanalesPorPreliminar();
  };

  useEffect(() => {
    (async () => {
      const perfil = await getPerfil();
      setEsAdmin(perfil?.rol === 'administrador');
      if (perfil?.rol === 'cajero') {
        // Cajero: solo los lotes de entrada de su sucursal
        setEsCajero(true);
        const { data, error } = await supabase
          .from('lotes_entrada')
          .select('*, sucursales(nombre)')
          .eq('sucursal_id', perfil.sucursal_id)
          .order('fecha_recepcion', { ascending: false });
        if (error) console.error('Error fetching lotes_entrada:', JSON.stringify(error, null, 2));
        setEntradasSucursal(data ?? []);
        setCargando(false);
        return;
      }
      const admin = perfil?.rol === 'administrador';
      const mapa = await fetchCanalesPorPreliminar();
      // Sucursal: solo los preliminares con lotes capturados por ella
      await fetchPreliminares(admin ? null : Object.keys(mapa));
    })();
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {/* En el desglose, el botón de regreso del header vuelve a la lista de preliminares */}
      <Header showBack onBackPress={seleccionado ? handleVolver : () => router.back()} />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {seleccionado === null ? (
          <View style={{ width: cardWidth }}>
            <Text style={[styles.pageTitle, { color: colors.text }]}>{esCajero ? 'Lotes de entrada' : 'Lotes preliminares'}</Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1, minWidth: 150 }}>
                <CampoFecha
                  modo="dia"
                  desde={filtroDia}
                  hasta={filtroDia}
                  onChange={(d) => { setFiltroDia(d); setFiltroDesde(''); setFiltroHasta(''); }}
                />
              </View>
              <View style={{ flex: 1, minWidth: 200 }}>
                <CampoFecha
                  modo="rango"
                  desde={filtroDesde}
                  hasta={filtroHasta}
                  onChange={(d, h) => { setFiltroDesde(d); setFiltroHasta(h); setFiltroDia(''); }}
                />
              </View>
              <TouchableOpacity
                disabled={!hayFiltro}
                onPress={() => { setFiltroDia(''); setFiltroDesde(''); setFiltroHasta(''); }}
                style={{ alignSelf: 'flex-end', height: 46, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderRadius: 12, borderColor: colors.accent + '44', backgroundColor: colors.card, opacity: hayFiltro ? 1 : 0.5 }}
              >
                <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>Limpiar</Text>
              </TouchableOpacity>
            </View>

            <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, gap: 10, marginBottom: 12, backgroundColor: colors.card }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>Reporte por periodo</Text>
              <CampoFecha
                modo="rango"
                desde={repDesde}
                hasta={repHasta}
                onChange={(d, h) => { setRepDesde(d); setRepHasta(h); }}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {(['excel', 'pdf'] as const).map(f => (
                  <TouchableOpacity
                    key={f}
                    onPress={() => descargarReportePeriodo(f)}
                    disabled={!repDesde || !repHasta || generandoPeriodo !== null}
                    activeOpacity={0.7}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accent + '15', opacity: !repDesde || !repHasta ? 0.5 : 1 }}
                  >
                    <MaterialCommunityIcons name={f === 'excel' ? 'file-excel-outline' : 'file-pdf-box'} size={18} color={colors.accent} />
                    <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>
                      {generandoPeriodo === f ? 'Generando…' : f === 'excel' ? 'Descargar Excel' : 'Descargar PDF'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {cargando ? (
              <SkeletonList count={3} height={96} />
            ) : (esCajero ? entradasFiltradas.length : preliminaresFiltrados.length) === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="pig" size={48} color={colors.text + '44'} />
                <Text style={{ color: colors.muted, textAlign: 'center', fontSize: fuentes.small, marginTop: 8 }}>
                  {(esCajero ? entradasSucursal : preliminares).length === 0
                    ? (esCajero ? 'Tu sucursal no tiene lotes de entrada registrados.' : 'No hay lotes preliminares registrados.')
                    : 'Ningún lote coincide con el filtro.'}
                </Text>
              </View>
            ) : (
              <>
                {esCajero
                  ? entradasFiltradas
                      .slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA)
                      .map(e => (
                        <EntradaCard key={e.id} entrada={e} isAdmin={esAdmin} onEditarCanales={() => openEditarCanales(e)} />
                      ))
                  : preliminaresFiltrados
                      .slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA)
                      .map(p => (
                        <PreliminarCard
                          key={p.id}
                          preliminar={p}
                          capturados={canalesPorPreliminar[p.id] || 0}
                          onPress={() => handleSeleccionar(p)}
                        />
                      ))}

                {totalPaginas > 1 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                    <TouchableOpacity
                      disabled={paginaActual <= 1}
                      onPress={() => setPagina(paginaActual - 1)}
                      style={[pagBtn, { borderColor: colors.accent + '44', backgroundColor: colors.card, opacity: paginaActual <= 1 ? 0.5 : 1 }]}
                    >
                      <MaterialCommunityIcons name="chevron-left" size={22} color={colors.accent} />
                    </TouchableOpacity>
                    <Text style={{ color: colors.text, fontSize: fuentes.small }}>
                      Página {paginaActual} de {totalPaginas}
                    </Text>
                    <TouchableOpacity
                      disabled={paginaActual >= totalPaginas}
                      onPress={() => setPagina(paginaActual + 1)}
                      style={[pagBtn, { borderColor: colors.accent + '44', backgroundColor: colors.card, opacity: paginaActual >= totalPaginas ? 0.5 : 1 }]}
                    >
                      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.accent} />
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </View>
        ) : (
          <View style={{ width: cardWidth }}>

            <View style={[styles.tarjeta, { backgroundColor: colors.card, borderColor: colors.accent + '55' }]}>
              <View style={styles.tarjetaHeader}>
                <View style={[styles.fechaBadge, { backgroundColor: colors.accent + '22' }]}>
                  <Text style={[styles.fechaDia, { color: colors.accent }]}>{new Date(seleccionado.fecha_compra).getDate()}</Text>
                  <Text style={[styles.fechaMes, { color: colors.accent }]}>
                    {new Date(seleccionado.fecha_compra).toLocaleDateString('es-CO', { month: 'short' })}
                  </Text>
                </View>
                <View style={styles.headerInfo}>
                  <Text style={[styles.tarjetaTitulo, { color: colors.text }]} numberOfLines={1}>
                    Lotes de entrada
                  </Text>
                  <Text style={[styles.headerSub, { color: colors.text + '99' }]}>
                    {seleccionado.cantidad_cerdo_en_pie.toLocaleString('en-US')} cerdos · {formatNum(seleccionado.peso_total_granja)} kg
                  </Text>
                </View>
              </View>
              <ProgresoCanales
                capturados={entradas.reduce((s, e) => s + (e.cantidad_canales || 0), 0)}
                esperados={seleccionado.cantidad_cerdo_en_pie * 2}
              />
            </View>

            <TouchableOpacity onPress={descargarReportePreliminar} disabled={generandoReporte} activeOpacity={0.7}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accent + '15', opacity: generandoReporte ? 0.6 : 1 }}>
              <MaterialCommunityIcons name="file-excel-outline" size={18} color={colors.accent} />
              <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>
                {generandoReporte ? 'Generando reporte…' : 'Excel por sucursal'}
              </Text>
            </TouchableOpacity>

            {cargandoEntradas ? (
              <SkeletonList count={2} height={110} />
            ) : entradas.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialCommunityIcons name="inbox-arrow-down" size={48} color={colors.text + '44'} />
                <Text style={{ color: colors.muted, textAlign: 'center', fontSize: fuentes.small, marginTop: 8 }}>
                  Este lote preliminar no tiene lotes de entrada registrados.
                </Text>
              </View>
            ) : (
              entradas.map(e => (
                <EntradaCard key={e.id} entrada={e} isAdmin={esAdmin} onEditarCanales={() => openEditarCanales(e)} />
              ))
            )}
          </View>
        )}
      </ScrollView>

      <EditarCanalesModal
        visible={showEditarCanales}
        entrada={editEntrada}
        pesos={editPesos}
        editMode={editMode}
        cargando={cargandoPesos}
        onClose={() => setShowEditarCanales(false)}
        onModificar={handleModificar}
        onCancelar={handleCancelarEdicion}
        onGuardar={handleGuardarCanales}
        onCambiarPeso={actualizarPeso}
      />

      <ConfirmarModificacionModal
        visible={showConfirmModal}
        guardando={guardandoCambios}
        onClose={() => setShowConfirmModal(false)}
        onConfirmar={confirmarGuardarCanales}
      />

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </View>
  );
}
