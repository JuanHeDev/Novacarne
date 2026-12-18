import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Movimiento, exportarLoteExcel, fetchMovimientosLote } from '../../lib/reportes';
import { useTheme } from '../../contexts/ThemeContext';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';
import AlertModal from '../AlertModal';
import AppModal from '../ui/AppModal';
import AppTextField from '../ui/AppTextField';
import PrimaryButton from '../ui/PrimaryButton';
import { LoteEntrada, formatNum } from './helpers';
import { styles } from './styles';

// Indicador en kg con icono; valor null = aún cargando
function KgTile({ icon, label, valor, color, conSigno }: { icon: string; label: string; valor: number | null; color: string; conSigno?: boolean }) {
  return (
    <View style={{ flex: 1, borderRadius: 14, padding: 10, gap: 6, backgroundColor: color + '14', borderWidth: 1, borderColor: color + '33' }}>
      <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: color + '26' }}>
        <MaterialCommunityIcons name={icon as any} size={17} color={color} />
      </View>
      <Text style={{ color, fontSize: fuentes.heading, fontWeight: '700' }} numberOfLines={1}>
        {valor === null ? '—' : `${conSigno && valor > 0 ? '+' : ''}${formatNum(valor)}`}
        <Text style={{ fontSize: fuentes.caption, fontWeight: '600' }}> kg</Text>
      </Text>
      <Text style={{ color: color + 'cc', fontSize: fuentes.caption, fontWeight: '600' }} numberOfLines={1}>{label}</Text>
    </View>
  );
}

// Un periodo de despiece finalizado y sus cortes
type Periodo = {
  id: string;
  peso_padre_kg: number;
  finalizado_at: string | null;
  despiece_lote: { peso_obtenido: number; productos: { nombre: string } | { nombre: string }[] | null }[];
};

export default function EntradaCard({
  entrada: e,
  onEditarCanales,
  isAdmin = false,
}: {
  entrada: LoteEntrada;
  onEditarCanales: () => void;
  isAdmin?: boolean;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const [desgloseAbierto, setDesgloseAbierto] = useState(false);
  const [periodos, setPeriodos] = useState<Periodo[] | null>(null);
  const [cargandoDesglose, setCargandoDesglose] = useState(false);
  const [historialAbierto, setHistorialAbierto] = useState(false);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [generandoExcel, setGenerandoExcel] = useState(false);

  const abrirHistorial = async () => {
    setHistorialAbierto(true);
    setCargandoHistorial(true);
    setMovimientos(await fetchMovimientosLote(e));
    setCargandoHistorial(false);
  };

  const descargarExcel = async () => {
    setGenerandoExcel(true);
    try {
      await exportarLoteExcel(e);
    } catch (err) {
      setAlertTitle('No se pudo generar el Excel'); setAlertMessage(String(err)); setAlertVisible(true);
    } finally {
      setGenerandoExcel(false);
    }
  };
  const [ajusteActivo, setAjusteActivo] = useState(false);
  const [cerradaLocal, setCerradaLocal] = useState(!!e.captura_cerrada);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [cerrandoCaptura, setCerrandoCaptura] = useState(false);
  const [eliminarPeriodo, setEliminarPeriodo] = useState<Periodo | null>(null);
  const [motivo, setMotivo] = useState('');
  const [guardandoEliminacion, setGuardandoEliminacion] = useState(false);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMessage, setAlertMessage] = useState('');

  // Kg de cortes y merma (kg de canal no convertidos) de todos los periodos finalizados del lote
  const [kgDespiezados, setKgDespiezados] = useState<number | null>(null);
  const [mermaKgTotal, setMermaKgTotal] = useState<number | null>(null);
  const [kgDesajuste, setKgDesajuste] = useState<number | null>(null);
  const [numAjustes, setNumAjustes] = useState(0);
  const cargarKgDespiezados = async () => {
    const consultas = [
      supabase.from('despiece_lote').select('proceso_id, peso_obtenido').eq('lote_id', e.id),
      supabase.from('procesos_despiece').select('peso_padre_kg').eq('lote_id', e.id).eq('estado', 'finalizado'),
      // La bitácora es solo para administradores; a otros perfiles la consulta devuelve vacío
      supabase.from('ajustes_despiece').select('proceso_id, tipo, antes, created_at').eq('lote_id', e.id).order('created_at', { ascending: true }),
    ] as const;
    const [{ data: cortes, error: errCortes }, { data: procesos, error: errProc }, { data: ajustes, error: errAjustes }] = await Promise.all(consultas);
    if (errCortes || errProc || errAjustes) {
      console.error('Error fetching kg despiece:', JSON.stringify(errCortes ?? errProc ?? errAjustes, null, 2));
      return;
    }
    const kgCortes = (cortes ?? []).reduce((s, c) => s + Number(c.peso_obtenido || 0), 0);
    const kgCanal = (procesos ?? []).reduce((s, p) => s + Number(p.peso_padre_kg || 0), 0);
    setKgDespiezados(kgCortes);
    setMermaKgTotal(Math.max(0, kgCanal - kgCortes));

    // Cambio neto: por periodo, kg de cortes actuales menos los originales (antes del primer ajuste).
    // Un periodo eliminado no tiene cortes actuales, así que resta su kg original.
    const kgActualPorProceso = new Map<string, number>();
    (cortes ?? []).forEach(c => kgActualPorProceso.set(c.proceso_id, (kgActualPorProceso.get(c.proceso_id) ?? 0) + Number(c.peso_obtenido || 0)));
    const kgOriginal = (antes: { cortes?: { peso_obtenido: number }[] }) =>
      (antes?.cortes ?? []).reduce((s, c) => s + Number(c.peso_obtenido || 0), 0);
    const porProceso = new Map<string, typeof ajustes>();
    (ajustes ?? []).forEach(a => porProceso.set(a.proceso_id, [...(porProceso.get(a.proceso_id) ?? []), a]));
    let desajuste = 0;
    porProceso.forEach((lista, procesoId) => {
      const original = kgOriginal(lista[0].antes);
      desajuste += (kgActualPorProceso.get(procesoId) ?? 0) - original;
    });
    setKgDesajuste(desajuste);
    setNumAjustes((ajustes ?? []).length);
  };
  useEffect(() => { cargarKgDespiezados(); }, [e.id]);

  const cargarDesglose = async () => {
    cargarKgDespiezados();
    setCargandoDesglose(true);
    const { data, error } = await supabase
      .from('procesos_despiece')
      .select('id, peso_padre_kg, finalizado_at, despiece_lote(peso_obtenido, productos(nombre))')
      .eq('lote_id', e.id)
      .eq('estado', 'finalizado')
      .order('finalizado_at', { ascending: true });
    if (error) console.error('Error fetching desglose:', JSON.stringify(error, null, 2));
    setPeriodos((data as Periodo[]) ?? []);
    setCargandoDesglose(false);
  };

  const toggleDesglose = async () => {
    const abrir = !desgloseAbierto;
    setDesgloseAbierto(abrir);
    if (!abrir) setAjusteActivo(false);
    if (abrir && periodos === null) await cargarDesglose();
  };

  const ajustar = (p: Periodo) => {
    router.push({ pathname: '/entradas/despiece', params: { ajuste: p.id, lote: e.id } });
  };

  // "Agregar": abre el último periodo para capturar cortes que faltaron
  const agregarCortes = () => {
    const ultimo = periodos?.[periodos.length - 1];
    if (ultimo) ajustar(ultimo);
  };

  const cerrarCaptura = async () => {
    setCerrandoCaptura(true);
    const { error } = await supabase.rpc('fn_cerrar_captura_lote', { p_lote_id: e.id });
    setCerrandoCaptura(false);
    if (error) {
      setAlertTitle('No se pudo cerrar la captura'); setAlertMessage(error.message); setAlertVisible(true);
      return;
    }
    setConfirmarCierre(false);
    setCerradaLocal(true);
    setAjusteActivo(false);
  };

  const confirmarEliminacion = async () => {
    if (!eliminarPeriodo) return;
    if (motivo.trim() === '') {
      setAlertTitle('Falta el motivo'); setAlertMessage('Indica el motivo de la eliminación.'); setAlertVisible(true);
      return;
    }
    setGuardandoEliminacion(true);
    const { error } = await supabase.rpc('fn_eliminar_despiece', { p_proceso_id: eliminarPeriodo.id, p_motivo: motivo.trim() });
    setGuardandoEliminacion(false);
    if (error) {
      setAlertTitle('No se pudo eliminar'); setAlertMessage(error.message); setAlertVisible(true);
      return;
    }
    setEliminarPeriodo(null);
    setMotivo('');
    await cargarDesglose();
  };

  return (
    <View style={[styles.tarjeta, { backgroundColor: colors.card, borderColor: colors.accent + '55' }]}>
      <View style={styles.tarjetaHeader}>
        <View style={[styles.fechaBadge, { backgroundColor: colors.accent + '22' }]}>
          <Text style={[styles.fechaDia, { color: colors.accent }]}>{new Date(e.fecha_recepcion).getDate()}</Text>
          <Text style={[styles.fechaMes, { color: colors.accent }]}>
            {new Date(e.fecha_recepcion).toLocaleDateString('es-CO', { month: 'short' })}
          </Text>
        </View>
        <View style={styles.headerInfo}>
          <Text style={[styles.tarjetaTitulo, { color: colors.text }]} numberOfLines={1}>
            {new Date(e.fecha_recepcion).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
        <TouchableOpacity accessibilityLabel={cerradaLocal ? 'Captura cerrada' : 'Editar canales'}
          style={[styles.canalesBtn, { backgroundColor: colors.accent + '22', opacity: cerradaLocal ? 0.5 : 1 }]}
          onPress={onEditarCanales}
          disabled={cerradaLocal}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons name={cerradaLocal ? 'lock' : 'format-list-numbered'} size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      {cerradaLocal && (
        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: 10, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: '#e74c3c1f' }}>
          <MaterialCommunityIcons name="lock" size={14} color="#e74c3c" />
          <Text style={{ color: '#e74c3c', fontSize: fuentes.caption, fontWeight: '700' }}>Captura cerrada</Text>
        </View>
      )}

      <View style={styles.metricasRow}>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="weight" size={18} color={colors.accent} />
          <Text style={[styles.metricaValor, { color: colors.text }]}>{formatNum(e.peso_total_lote)} kg</Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Peso lote</Text>
        </View>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="store" size={18} color={colors.accent} />
          <Text style={[styles.metricaValorSmall, { color: colors.text }]} numberOfLines={1}>
            {e.sucursales?.nombre || '—'}
          </Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Sucursal</Text>
        </View>
      </View>

      <View style={styles.metricasRow}>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="flag" size={18} color={colors.accent} />
          <Text style={[styles.metricaValorSmall, { color: colors.text }]} numberOfLines={1}>
            {e.canales_nacionales ?? '—'} / {e.canales_extranjeros ?? '—'}
          </Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Nacionales / extranjeros</Text>
        </View>
        <View style={[styles.metrica, { backgroundColor: colors.accent + '11' }]}>
          <MaterialCommunityIcons name="pig-variant" size={18} color={colors.accent} />
          <Text style={[styles.metricaValorSmall, { color: colors.text }]} numberOfLines={1}>
            {e.cabezas_cantidad ?? '—'} · {e.cabezas_kg != null ? `${formatNum(e.cabezas_kg)} kg` : '—'}
          </Text>
          <Text style={[styles.metricaLabel, { color: colors.text + '99' }]}>Cabezas (unid. · kg)</Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <KgTile icon="knife" label="Despiezado" valor={kgDespiezados} color={colors.accent} />
        <KgTile icon="minus-circle-outline" label="Merma" valor={mermaKgTotal} color="#d68910" />
        {isAdmin && <KgTile icon="swap-horizontal-bold" label={`Cambio neto${numAjustes ? ` · ${numAjustes} aj.` : ''}`} valor={kgDesajuste} color="#e74c3c" conSigno />}
      </View>

      <View style={[styles.capturaRow, { borderTopColor: colors.accent + '22' }]}>
        <MaterialCommunityIcons name="account" size={16} color={colors.accent} />
        <Text style={[styles.capturaText, { color: colors.text + '99' }]} numberOfLines={1}>
          Capturado por: {e.capturado_por || '—'}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <TouchableOpacity onPress={abrirHistorial} activeOpacity={0.7}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accent + '15' }}>
          <MaterialCommunityIcons name="history" size={18} color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>Historial</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={descargarExcel} disabled={generandoExcel} activeOpacity={0.7}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accent + '15', opacity: generandoExcel ? 0.6 : 1 }}>
          <MaterialCommunityIcons name="file-excel-outline" size={18} color={colors.accent} />
          <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>{generandoExcel ? 'Generando…' : 'Excel'}</Text>
        </TouchableOpacity>
      </View>

      {e.notas ? (
        <View style={[styles.notasContainer, { borderTopColor: colors.accent + '22', backgroundColor: colors.accent + '0d' }]}>
          <MaterialCommunityIcons name="note-text-outline" size={16} color={colors.accent} />
          <Text style={[styles.notasText, { color: colors.text + 'bb' }]} numberOfLines={2}>
            {e.notas}
          </Text>
        </View>
      ) : null}

      <TouchableOpacity
        onPress={toggleDesglose}
        activeOpacity={0.7}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.accent + '44' }}
      >
        <MaterialCommunityIcons name={desgloseAbierto ? 'chevron-up' : 'chevron-down'} size={20} color={colors.accent} />
        <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>
          {desgloseAbierto ? 'Ocultar desglose' : 'Ver desglose'}
        </Text>
      </TouchableOpacity>

      {desgloseAbierto && isAdmin && !cerradaLocal && periodos && periodos.length > 0 && (
        <TouchableOpacity
          onPress={() => setAjusteActivo(!ajusteActivo)}
          activeOpacity={0.7}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8, paddingVertical: 10, borderRadius: 12, backgroundColor: ajusteActivo ? colors.accent : colors.accent + '15' }}
        >
          <MaterialCommunityIcons name="pencil-outline" size={18} color={ajusteActivo ? colors.onAccent : colors.accent} />
          <Text style={{ color: ajusteActivo ? colors.onAccent : colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>Ajuste</Text>
        </TouchableOpacity>
      )}

      {desgloseAbierto && isAdmin && ajusteActivo && !cerradaLocal && periodos && periodos.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          <TouchableOpacity
            onPress={agregarCortes}
            activeOpacity={0.7}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accent + '22' }}
          >
            <MaterialCommunityIcons name="plus" size={18} color={colors.accent} />
            <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>Agregar</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setConfirmarCierre(true)}
            activeOpacity={0.7}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: '#e74c3c22' }}
          >
            <MaterialCommunityIcons name="lock-outline" size={18} color="#e74c3c" />
            <Text style={{ color: '#e74c3c', fontSize: fuentes.small, fontWeight: '600' }}>Cerrar captura</Text>
          </TouchableOpacity>
        </View>
      )}

      {desgloseAbierto && (
        <View style={{ marginTop: 12, gap: 10 }}>
          {cargandoDesglose ? (
            <Text style={{ color: colors.muted, fontSize: fuentes.small, textAlign: 'center' }}>Cargando desglose…</Text>
          ) : !periodos || periodos.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: fuentes.small, textAlign: 'center' }}>Este lote no tiene despiece registrado.</Text>
          ) : (
            periodos.map((p, i) => {
              const obtenidoKg = p.despiece_lote.reduce((s, c) => s + Number(c.peso_obtenido || 0), 0);
              const mermaKg = Number(p.peso_padre_kg) - obtenidoKg;
              return (
                <View key={p.id} style={{ borderRadius: 12, padding: 12, backgroundColor: colors.accent + '0d', borderWidth: 1, borderColor: colors.accent + '22' }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={{ color: colors.text, fontSize: fuentes.small, fontWeight: '700' }}>
                      Periodo {i + 1}
                      {p.finalizado_at ? ` · ${new Date(p.finalizado_at).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>{formatNum(Number(p.peso_padre_kg))} kg canal</Text>
                  </View>
                  {p.despiece_lote.map((c, j) => (
                    <View key={j} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderTopWidth: j === 0 ? 0 : 1, borderTopColor: colors.accent + '1a' }}>
                      <Text style={{ color: colors.text, fontSize: fuentes.small, flex: 1, marginRight: 8 }} numberOfLines={1}>
                        {(Array.isArray(c.productos) ? c.productos[0]?.nombre : c.productos?.nombre) || 'Sin producto'}
                      </Text>
                      <Text style={{ color: colors.text, fontSize: fuentes.small, fontWeight: '600' }}>{formatNum(Number(c.peso_obtenido))} kg</Text>
                    </View>
                  ))}
                  {mermaKg > 0.001 && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderTopWidth: 1, borderTopColor: colors.accent + '1a' }}>
                      <Text style={{ color: colors.muted, fontSize: fuentes.small, fontStyle: 'italic' }}>Merma</Text>
                      <Text style={{ color: colors.muted, fontSize: fuentes.small }}>{formatNum(mermaKg)} kg</Text>
                    </View>
                  )}

                  {ajusteActivo && isAdmin && !cerradaLocal && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <TouchableOpacity
                        onPress={() => ajustar(p)}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 10, backgroundColor: colors.accent + '22' }}
                      >
                        <MaterialCommunityIcons name="pencil" size={16} color={colors.accent} />
                        <Text style={{ color: colors.accent, fontSize: fuentes.small, fontWeight: '600' }}>Ajustar</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => { setMotivo(''); setEliminarPeriodo(p); }}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: 10, backgroundColor: '#e74c3c22' }}
                      >
                        <MaterialCommunityIcons name="delete" size={16} color="#e74c3c" />
                        <Text style={{ color: '#e74c3c', fontSize: fuentes.small, fontWeight: '600' }}>Eliminar</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>
      )}

      <AppModal visible={eliminarPeriodo !== null} onRequestClose={() => setEliminarPeriodo(null)} width={340}>
        <Text style={{ color: colors.text, fontSize: fuentes.heading, fontWeight: '700' }}>Eliminar periodo</Text>
        <Text style={{ color: colors.muted, fontSize: fuentes.small }}>
          Se revierte el stock de sus cortes y el canal. Queda registrado en la bitácora con el motivo.
        </Text>
        <AppTextField placeholder="Motivo" value={motivo} onChangeText={setMotivo} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <PrimaryButton label="Cancelar" variant="outline" onPress={() => setEliminarPeriodo(null)} style={{ flex: 1 }} />
          <PrimaryButton label={guardandoEliminacion ? 'Eliminando…' : 'Eliminar'} variant="danger" disabled={guardandoEliminacion} onPress={confirmarEliminacion} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AppModal visible={confirmarCierre} onRequestClose={() => setConfirmarCierre(false)} width={340}>
        <Text style={{ color: colors.text, fontSize: fuentes.heading, fontWeight: '700' }}>Cerrar captura del lote</Text>
        <Text style={{ color: colors.muted, fontSize: fuentes.small }}>
          Después de cerrarla no se podrán modificar canales, despieces, ajustes ni eliminaciones de este lote. Esta acción no se puede deshacer.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <PrimaryButton label="Cancelar" variant="outline" onPress={() => setConfirmarCierre(false)} style={{ flex: 1 }} />
          <PrimaryButton label={cerrandoCaptura ? 'Cerrando…' : 'Cerrar captura'} variant="danger" disabled={cerrandoCaptura} onPress={cerrarCaptura} style={{ flex: 1 }} />
        </View>
      </AppModal>

      <AppModal visible={historialAbierto} onRequestClose={() => setHistorialAbierto(false)} width={380}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, fontSize: fuentes.heading, fontWeight: '700' }}>Historial del lote</Text>
          <TouchableOpacity onPress={() => setHistorialAbierto(false)} accessibilityLabel="Cerrar historial" hitSlop={10}
            style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent + '15' }}>
            <MaterialCommunityIcons name="close" size={18} color={colors.accent} />
          </TouchableOpacity>
        </View>
        <ScrollView style={{ maxHeight: 420 }}>
          {cargandoHistorial ? (
            <Text style={{ color: colors.muted, fontSize: fuentes.small }}>Cargando…</Text>
          ) : movimientos.map((m, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.accent + '22' }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: colors.accent }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: fuentes.small, fontWeight: '600' }}>{m.titulo}</Text>
                <Text style={{ color: colors.text + 'cc', fontSize: fuentes.caption }}>{m.detalle}</Text>
                <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>
                  {new Date(m.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                  {m.usuario ? ` · ${m.usuario}` : ''}
                </Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </AppModal>

      <AlertModal visible={alertVisible} title={alertTitle} message={alertMessage} onClose={() => setAlertVisible(false)} />
    </View>
  );
}
