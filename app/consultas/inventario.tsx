import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { formatNum } from '../../components/lotes/helpers';
import Header from '../../components/Header';
import CampoFecha from '../../components/ui/CampoFecha';
import { useTheme } from '../../contexts/ThemeContext';
import { useBreakpoint } from '../../hooks/useBreakpoint';
import { getPerfil } from '../../lib/perfil';
import { supabase } from '../../lib/supabase';
import { fuentes } from '../../lib/tipografia';

interface Sucursal { id: string; nombre: string }
interface Fila { key: string; producto: string; codigo: string | null; categoria: string | null; unidad: string; sucursalId: string; saldo: number }

const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Inventario a la fecha: stock actual menos los movimientos posteriores al final del día elegido.
// Supone que todo cambio de stock queda en inventario_log (kardex).
export default function Inventario() {
  const { isDark, colors } = useTheme();
  const { isWeb } = useBreakpoint();
  const [fecha, setFecha] = useState(hoyISO());
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [sucursalId, setSucursalId] = useState<string | null>(null); // null = todas
  const [categoria, setCategoria] = useState<string | null>(null); // null = todas
  const [fijaSucursal, setFijaSucursal] = useState(false); // cajero: solo su sucursal
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    (async () => {
      const perfil = await getPerfil();
      const { data } = await supabase.from('sucursales').select('id, nombre').is('deleted_at', null).order('nombre');
      setSucursales(data ?? []);
      if (perfil && perfil.rol !== 'administrador' && perfil.sucursal_id) {
        setFijaSucursal(true);
        setSucursalId(perfil.sucursal_id);
      }
    })();
  }, []);

  useEffect(() => {
    let activo = true;
    (async () => {
      setCargando(true);
      const finDia = new Date(`${fecha}T23:59:59.999`).toISOString();
      let stockQ = supabase.from('stock_sucursal').select('sucursal_id, producto_id, stock_actual, productos(nombre, codigo_barras, categoria, unidad_medida)');
      // Las mermas solo quedan en el kardex (no mueven stock, ver fn_finalizar_despiece) y van en kg: no se restan del saldo
      let movQ = supabase.from('inventario_log').select('sucursal_id, producto_id, cantidad').gt('created_at', finDia).neq('tipo_movimiento', 'merma');
      if (sucursalId) {
        stockQ = stockQ.eq('sucursal_id', sucursalId);
        movQ = movQ.eq('sucursal_id', sucursalId);
      }
      const [{ data: stock }, { data: movs }] = await Promise.all([stockQ, movQ]);
      if (!activo) return;

      const posteriores = new Map<string, number>();
      (movs ?? []).forEach(m => {
        const k = `${m.sucursal_id}|${m.producto_id}`;
        posteriores.set(k, (posteriores.get(k) ?? 0) + Number(m.cantidad || 0));
      });

      const lista: Fila[] = (stock ?? []).map(s => {
        const p: any = s.productos;
        const prod = Array.isArray(p) ? p[0] : p;
        const key = `${s.sucursal_id}|${s.producto_id}`;
        return {
          key,
          producto: prod?.nombre ?? 'Sin producto',
          codigo: prod?.codigo_barras ?? null,
          categoria: prod?.categoria ?? null,
          unidad: prod?.unidad_medida ?? 'kg',
          sucursalId: s.sucursal_id,
          saldo: Number(s.stock_actual || 0) - (posteriores.get(key) ?? 0),
        };
      }).sort((a, b) => a.producto.localeCompare(b.producto));

      setFilas(lista);
      setCargando(false);
    })();
    return () => { activo = false; };
  }, [fecha, sucursalId]);

  const categorias = [...new Set(filas.map(f => f.categoria).filter((c): c is string => !!c))].sort();
  const visibles = categoria ? filas.filter(f => f.categoria === categoria) : filas;
  const nombreSucursal = (id: string) => sucursales.find(s => s.id === id)?.nombre ?? '—';
  const chipStyle = (activo: boolean) => ({
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1.5,
    borderColor: colors.accent, backgroundColor: activo ? colors.accent : 'transparent',
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <Header showBack />

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.wrapper, { width: isWeb ? 720 : '100%' }]}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.accent + '55' }]}>
            <Text style={[styles.titulo, { color: colors.text }]}>Inventario</Text>
            <Text style={{ color: colors.muted, fontSize: fuentes.small }}>Existencias al final del día seleccionado</Text>

            <CampoFecha modo="dia" desde={fecha} hasta={fecha} onChange={d => setFecha(d)} />

            {!fijaSucursal && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                <TouchableOpacity onPress={() => setSucursalId(null)} style={chipStyle(sucursalId === null)}>
                  <Text style={{ color: sucursalId === null ? colors.onAccent : colors.accent, fontWeight: '600' }}>Todas</Text>
                </TouchableOpacity>
                {sucursales.map(s => (
                  <TouchableOpacity key={s.id} onPress={() => setSucursalId(s.id)} style={chipStyle(sucursalId === s.id)}>
                    <Text style={{ color: sucursalId === s.id ? colors.onAccent : colors.accent, fontWeight: '600' }}>{s.nombre}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>

          <View style={{ gap: 8, marginTop: 12 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 12 }}>
              <TouchableOpacity onPress={() => setCategoria(null)} style={chipStyle(categoria === null)}>
                <Text style={{ color: categoria === null ? colors.onAccent : colors.accent, fontWeight: '600' }}>Todas las categorías</Text>
              </TouchableOpacity>
              {categorias.map(c => (
                <TouchableOpacity key={c} onPress={() => setCategoria(c)} style={chipStyle(categoria === c)}>
                  <Text style={{ color: categoria === c ? colors.onAccent : colors.accent, fontWeight: '600' }}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <View style={{ gap: 8, marginTop: 12 }}>
            {cargando ? (
              <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 20 }}>Cargando…</Text>
            ) : visibles.length === 0 ? (
              <View style={styles.vacio}>
                <MaterialCommunityIcons name="package-variant-closed" size={48} color={colors.text + '44'} />
                <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 8 }}>No hay productos con existencias.</Text>
              </View>
            ) : visibles.map(f => (
              <View key={f.key} style={[styles.fila, { backgroundColor: colors.card, borderColor: colors.accent + '33' }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: fuentes.small, fontWeight: '600' }}>{f.producto}</Text>
                  <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>
                    {[f.categoria, f.codigo, sucursalId ? null : nombreSucursal(f.sucursalId)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: f.saldo < 0 ? '#e74c3c' : colors.accent, fontSize: fuentes.heading, fontWeight: '700' }}>
                    {formatNum(f.saldo)} {f.unidad === 'pzas' ? 'pzas' : 'kg'}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: fuentes.caption }}>{f.unidad === 'pzas' ? 'Piezas' : 'Kilogramos'}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { alignItems: 'center', padding: 16, paddingBottom: 32 },
  wrapper: { gap: 0 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  titulo: { fontSize: fuentes.title, fontWeight: 'bold' },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, borderWidth: 1, padding: 12 },
  vacio: { alignItems: 'center', paddingVertical: 40 },
});
