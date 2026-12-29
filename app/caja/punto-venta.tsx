import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AlertModal from '../../components/AlertModal';
import Header from '../../components/Header';
import AppModal from '../../components/ui/AppModal';
import PrimaryButton from '../../components/ui/PrimaryButton';
import { useTheme } from '../../contexts/ThemeContext';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { leerCola } from '../../lib/envioDespiece';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';

interface Producto { id: string; nombre: string; categoria: string | null; unidad_medida: string | null; precio_venta: number }
interface Linea { producto: Producto; cantidad: number }
type Metodo = 'efectivo' | 'tarjeta' | 'transferencia';

const METODOS: { id: Metodo; label: string; icono: string }[] = [
  { id: 'efectivo', label: 'Efectivo', icono: 'cash' },
  { id: 'tarjeta', label: 'Tarjeta', icono: 'credit-card-outline' },
  { id: 'transferencia', label: 'Transferencia', icono: 'bank-transfer' },
];

const money = (n: number) => `$${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const paso = (p: Producto) => (p.unidad_medida === 'pzas' ? 1 : 0.5);
const cantidadTexto = (l: Linea) => `${l.cantidad.toLocaleString('es-MX', { maximumFractionDigits: 2 })} ${l.producto.unidad_medida === 'pzas' ? 'pzas' : 'kg'}`;

// Punto de venta al estilo de Odoo POS: categorías y productos a la izquierda, orden a la derecha
// (en móvil la orden se abre desde la barra inferior).
export default function PuntoVenta() {
  const { isDark, colors } = useTheme();
  const { isWeb, isTablet } = useBreakpoint();
  const panelLateral = isWeb || isTablet;
  const router = useRouter();

  const [productos, setProductos] = useState<Producto[]>([]);
  const [cerrandoTurno, setCerrandoTurno] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const [efectivoContado, setEfectivoContado] = useState('');
  const [observacionesCierre, setObservacionesCierre] = useState('');
  const [corteCerrado, setCorteCerrado] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [ordenAbierta, setOrdenAbierta] = useState(false);
  const [cobrando, setCobrando] = useState(false);
  const [metodo, setMetodo] = useState<Metodo>('efectivo');
  const [guardando, setGuardando] = useState(false);
  const [alerta, setAlerta] = useState<{ titulo: string; mensaje: string; tipo: 'success' | 'error' } | null>(null);

  useEffect(() => {
    supabase
      .from('productos')
      .select('id, nombre, categoria, unidad_medida, precio_venta')
      .is('deleted_at', null)
      .or('es_insumo.is.null,es_insumo.eq.false')
      .order('nombre')
      .then(({ data }) => setProductos((data as Producto[]) ?? []));
  }, []);

  const categorias = useMemo(
    () => [...new Set(productos.map(p => p.categoria).filter((c): c is string => !!c))].sort(),
    [productos],
  );
  const visibles = useMemo(() => productos.filter(p =>
    (!categoria || p.categoria === categoria) &&
    (!busqueda.trim() || p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase())),
  ), [productos, categoria, busqueda]);

  const total = lineas.reduce((s, l) => s + Math.round(l.producto.precio_venta * l.cantidad * 100) / 100, 0);
  const unidades = lineas.length;
  const columnas = panelLateral ? 4 : 2;

  const agregar = (p: Producto) => {
    Haptics.selectionAsync();
    setLineas(prev => {
      const existe = prev.find(l => l.producto.id === p.id);
      return existe
        ? prev.map(l => (l.producto.id === p.id ? { ...l, cantidad: l.cantidad + paso(p) } : l))
        : [...prev, { producto: p, cantidad: paso(p) }];
    });
  };

  const ajustar = (id: string, delta: number) => {
    setLineas(prev => prev
      .map(l => (l.producto.id === id ? { ...l, cantidad: Math.round((l.cantidad + delta) * 100) / 100 } : l))
      .filter(l => l.cantidad > 0));
  };

  const cobrar = async () => {
    setGuardando(true);
    const { error } = await supabase.rpc('fn_registrar_venta', {
      p_items: lineas.map(l => ({ producto_id: l.producto.id, cantidad: l.cantidad })),
      p_metodo: metodo,
    });
    setGuardando(false);
    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlerta({ titulo: 'No se pudo cobrar', mensaje: /no está autorizado/i.test(error.message) ? 'Este dispositivo no está autorizado para caja. Pide al administrador que lo registre en Consultas > Dispositivos.' : error.message, tipo: 'error' });
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setLineas([]);
    setCobrando(false);
    setOrdenAbierta(false);
    setAlerta({ titulo: 'Venta registrada', mensaje: `Cobro de ${money(total)} con ${metodo}.`, tipo: 'success' });
  };

  const cerrarTurno = async () => {
    const contado = parseFloat(efectivoContado.replace(',', '.'));
    if (isNaN(contado) || contado < 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlerta({ titulo: 'Error', mensaje: 'Ingresa el efectivo contado en caja.', tipo: 'error' });
      return;
    }
    setCerrandoTurno(true);
    // El servidor no sabe de los despieces sin subir: se bloquea desde el dispositivo que los tiene
    if ((await leerCola()).length > 0) {
      setCerrandoTurno(false);
      setConfirmarCierre(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlerta({ titulo: 'No se pudo cerrar el turno', mensaje: 'Hay despieces pendientes de subir en este dispositivo.', tipo: 'error' });
      return;
    }
    const { data, error } = await supabase.rpc('fn_cerrar_turno', {
      p_saldo_real: contado,
      p_observaciones: observacionesCierre,
    });
    setCerrandoTurno(false);
    setConfirmarCierre(false);
    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setAlerta({ titulo: 'No se pudo cerrar el turno', mensaje: /no está autorizado/i.test(error.message) ? 'Este dispositivo no está autorizado para caja. Pide al administrador que lo registre en Consultas > Dispositivos.' : error.message, tipo: 'error' });
      return;
    }
    const c = data as { saldo_esperado: number; saldo_real: number; diferencia: number };
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setLineas([]);
    setEfectivoContado('');
    setObservacionesCierre('');
    setCorteCerrado(true);
    setAlerta({
      titulo: 'Turno cerrado',
      mensaje: `Efectivo esperado ${money(c.saldo_esperado)} · contado ${money(c.saldo_real)} · diferencia ${money(c.diferencia)}.`,
      tipo: 'success',
    });
  };

  const Orden = (
    <View style={[styles.orden, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.ordenTitulo, { color: colors.text }]}>Orden actual</Text>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8 }}>
        {lineas.length === 0 ? (
          <View style={styles.vacio}>
            <MaterialCommunityIcons name="cart-outline" size={40} color={colors.text + '44'} />
            <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8 }}>Toca un producto para agregarlo.</Text>
          </View>
        ) : lineas.map(l => (
          <View key={l.producto.id} style={[styles.linea, { borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>{l.producto.nombre}</Text>
              <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>{money(l.producto.precio_venta)} · {cantidadTexto(l)}</Text>
            </View>
            <View style={styles.stepper}>
              <TouchableOpacity onPress={() => ajustar(l.producto.id, -paso(l.producto))} style={[styles.stepBtn, { borderColor: colors.accent }]}>
                <MaterialCommunityIcons name="minus" size={16} color={colors.accent} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => ajustar(l.producto.id, paso(l.producto))} style={[styles.stepBtn, { borderColor: colors.accent }]}>
                <MaterialCommunityIcons name="plus" size={16} color={colors.accent} />
              </TouchableOpacity>
            </View>
            <Text style={{ color: colors.text, fontWeight: '700', minWidth: 80, textAlign: 'right' }}>
              {money(Math.round(l.producto.precio_venta * l.cantidad * 100) / 100)}
            </Text>
          </View>
        ))}
      </ScrollView>
      <View style={[styles.totalFila, { borderTopColor: colors.border }]}>
        <Text style={{ color: colors.muted, fontWeight: '600' }}>Total</Text>
        <Text style={{ color: colors.accent, fontSize: fuentes.title, fontWeight: '800' }}>{money(total)}</Text>
      </View>
      <PrimaryButton label={`Cobrar${unidades ? ` (${unidades})` : ''}`} disabled={unidades === 0} onPress={() => setCobrando(true)} />
      <PrimaryButton variant="outline" label="Cerrar turno" onPress={() => setConfirmarCierre(true)} />
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />

      <View style={[styles.cuerpo, { flexDirection: panelLateral ? 'row' : 'column' }]}>
        <View style={{ flex: 1, padding: 12, gap: 10 }}>
          <View style={[styles.buscador, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <MaterialCommunityIcons name="magnify" size={20} color={colors.muted} />
            <TextInput
              value={busqueda}
              onChangeText={setBusqueda}
              placeholder="Buscar producto"
              placeholderTextColor={colors.muted}
              style={{ flex: 1, color: colors.text, fontSize: 15 }}
            />
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
            {[null, ...categorias].map(c => {
              const activo = categoria === c;
              return (
                <TouchableOpacity
                  key={c ?? 'todas'}
                  onPress={() => setCategoria(c)}
                  style={[styles.tab, { borderColor: colors.accent, backgroundColor: activo ? colors.accent : 'transparent' }]}
                >
                  <Text style={{ color: activo ? colors.onAccent : colors.accent, fontWeight: '600' }}>{c ?? 'Todas'}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.grid}>
            {visibles.map(p => {
              const enOrden = lineas.find(l => l.producto.id === p.id);
              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => agregar(p)}
                  activeOpacity={0.7}
                  style={[styles.tarjeta, {
                    width: `${100 / columnas - 2}%`,
                    backgroundColor: colors.card,
                    borderColor: enOrden ? colors.accent : colors.border,
                  }]}
                >
                  {enOrden && (
                    <View style={[styles.badge, { backgroundColor: colors.accent }]}>
                      <Text style={{ color: colors.onAccent, fontSize: 11, fontWeight: '700' }}>
                        {enOrden.cantidad.toLocaleString('es-MX', { maximumFractionDigits: 2 })}
                      </Text>
                    </View>
                  )}
                  <View style={[styles.icono, { backgroundColor: colors.accent + '1a' }]}>
                    <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 18 }}>
                      {p.nombre.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13, textAlign: 'center' }} numberOfLines={2}>{p.nombre}</Text>
                  <Text style={{ color: colors.accent, fontWeight: '700' }}>{money(p.precio_venta)}</Text>
                  <Text style={{ color: colors.muted, fontSize: 11 }}>{p.unidad_medida === 'pzas' ? 'por pieza' : 'por kg'}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {panelLateral ? (
          <View style={{ width: 340, padding: 12 }}>{Orden}</View>
        ) : (
          <TouchableOpacity
            onPress={() => setOrdenAbierta(true)}
            activeOpacity={0.8}
            style={[styles.barra, { backgroundColor: colors.accent }]}
          >
            <Text style={{ color: colors.onAccent, fontWeight: '700' }}>{unidades} {unidades === 1 ? 'producto' : 'productos'}</Text>
            <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 16 }}>Ver orden · {money(total)}</Text>
          </TouchableOpacity>
        )}
      </View>

      <AppModal visible={ordenAbierta && !panelLateral} onRequestClose={() => setOrdenAbierta(false)} width="92%" style={{ maxHeight: '85%' }}>
        <View style={{ height: 420 }}>{Orden}</View>
        <TouchableOpacity onPress={() => setOrdenAbierta(false)} style={{ alignItems: 'center', paddingTop: 8 }}>
          <Text style={{ color: colors.muted }}>Seguir vendiendo</Text>
        </TouchableOpacity>
      </AppModal>

      <AppModal visible={cobrando} onRequestClose={() => setCobrando(false)} width={360}>
        <Text style={{ color: colors.text, fontSize: fuentes.heading, fontWeight: '700' }}>Cobro</Text>
        <Text style={{ color: colors.accent, fontSize: fuentes.display, fontWeight: '800', textAlign: 'center' }}>{money(total)}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {METODOS.map(m => {
            const activo = metodo === m.id;
            return (
              <TouchableOpacity
                key={m.id}
                onPress={() => setMetodo(m.id)}
                style={[styles.metodo, { borderColor: colors.accent, backgroundColor: activo ? colors.accent : 'transparent' }]}
              >
                <MaterialCommunityIcons name={m.icono as never} size={24} color={activo ? colors.onAccent : colors.accent} />
                <Text style={{ color: activo ? colors.onAccent : colors.accent, fontWeight: '600', fontSize: 12 }}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <PrimaryButton label={guardando ? 'Cobrando…' : 'Confirmar cobro'} disabled={guardando} onPress={cobrar} />
      </AppModal>

      <AppModal visible={confirmarCierre} onRequestClose={() => setConfirmarCierre(false)} width={360}>
        <Text style={{ color: colors.text, fontSize: fuentes.heading, fontWeight: '700' }}>Corte de caja</Text>
        <Text style={{ color: colors.muted, textAlign: 'center' }}>Cuenta el efectivo en caja y captúralo. Después de cerrar no podrás cobrar hasta abrir un nuevo turno.</Text>
        <TextInput
          value={efectivoContado}
          onChangeText={setEfectivoContado}
          placeholder="Efectivo contado"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        />
        <TextInput
          value={observacionesCierre}
          onChangeText={setObservacionesCierre}
          placeholder="Observaciones (opcional)"
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        />
        <PrimaryButton label={cerrandoTurno ? 'Cerrando…' : 'Cerrar turno'} variant="danger" disabled={cerrandoTurno} onPress={cerrarTurno} />
        <PrimaryButton variant="outline" label="Cancelar" disabled={cerrandoTurno} onPress={() => setConfirmarCierre(false)} />
      </AppModal>

      <AlertModal
        visible={!!alerta}
        title={alerta?.titulo ?? ''}
        message={alerta?.mensaje ?? ''}
        tipo={alerta?.tipo}
        onClose={() => {
          setAlerta(null);
          if (corteCerrado) router.replace('/caja/abrir-turno');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  cuerpo: { flex: 1 },
  buscador: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 44 },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4, paddingBottom: 90 },
  tarjeta: { borderWidth: 1.5, borderRadius: 14, padding: 10, alignItems: 'center', gap: 4, minHeight: 130 },
  icono: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 6, right: 6, minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  orden: { flex: 1, borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  ordenTitulo: { fontSize: fuentes.heading, fontWeight: '700' },
  vacio: { alignItems: 'center', paddingVertical: 40 },
  linea: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, paddingVertical: 8 },
  stepper: { flexDirection: 'row', gap: 6 },
  stepBtn: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  totalFila: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, paddingTop: 10 },
  barra: { position: 'absolute', left: 12, right: 12, bottom: 12, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metodo: { flex: 1, alignItems: 'center', gap: 6, borderWidth: 1.5, borderRadius: 12, paddingVertical: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 44, fontSize: 15 },
});
