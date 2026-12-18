import ExcelJS from 'exceljs/dist/exceljs.min.js';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { LoteEntrada, formatNum } from '../components/lotes/helpers';
import { supabase } from './supabase';

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface Movimiento {
  fecha: string;
  titulo: string;
  detalle: string;
  usuario: string | null;
}

export interface ResumenLote {
  canales: number;
  nacionales: number;
  extranjeros: number;
  cabezas: number;
  kgCabezas: number;
  kgCanal: number;
  kgCortes: number;
  merma: number;
}

type Corte = { nombre: string; kg: number };

const nombreProd = (p: { nombre: string } | { nombre: string }[] | null) =>
  (Array.isArray(p) ? p[0]?.nombre : p?.nombre) ?? 'Sin producto';

// Suma los kg por nombre de corte: "Lomo 12 kg · Costilla 8 kg"
const textoCortes = (lista: Corte[]) => {
  const suma = new Map<string, number>();
  lista.forEach(c => suma.set(c.nombre, (suma.get(c.nombre) ?? 0) + c.kg));
  return [...suma.entries()].map(([n, k]) => `${n} ${formatNum(k)} kg`).join(' · ') || 'Sin cortes';
};

// Historial de un lote: registro, cambios de canales, despieces y ajustes/eliminaciones con sus cortes y autor
export async function fetchMovimientosLote(e: LoteEntrada): Promise<Movimiento[]> {
  const [{ data: cambios }, { data: procs }, { data: ajs }, { data: cortes }] = await Promise.all([
    supabase.from('lotes_entrada_cambios').select('created_at, antes, despues, usuario_nombre').eq('lote_id', e.id),
    supabase.from('procesos_despiece').select('id, finalizado_at, peso_padre_kg, usuario_nombre').eq('lote_id', e.id).eq('estado', 'finalizado'),
    supabase.from('ajustes_despiece').select('proceso_id, created_at, tipo, motivo, antes, usuario_nombre').eq('lote_id', e.id),
    supabase.from('despiece_lote').select('proceso_id, peso_obtenido, productos(nombre)').eq('lote_id', e.id),
  ]);

  // Cortes actuales por periodo
  const cortesDe = new Map<string, Corte[]>();
  (cortes ?? []).forEach(c => cortesDe.set(c.proceso_id, [
    ...(cortesDe.get(c.proceso_id) ?? []), { nombre: nombreProd(c.productos), kg: Number(c.peso_obtenido || 0) },
  ]));

  // Cortes del estado anterior a cada ajuste (están en la bitácora); sus nombres se buscan aparte
  const cortesAntes = (a: { antes: unknown }) =>
    ((a.antes as { cortes?: { producto_id: string; peso_obtenido: number }[] } | null)?.cortes ?? []);
  const idsAntes = [...new Set((ajs ?? []).flatMap(a => cortesAntes(a).map(c => c.producto_id)))];
  const { data: prods } = idsAntes.length
    ? await supabase.from('productos').select('id, nombre').in('id', idsAntes)
    : { data: [] as { id: string; nombre: string }[] };
  const nombrePorId = new Map((prods ?? []).map(p => [p.id, p.nombre]));

  const origen = e.canales_nacionales != null
    ? ` (${e.canales_nacionales} nacionales · ${e.canales_extranjeros ?? 0} extranjeros)`
    : '';
  const cabezas = e.cabezas_cantidad != null
    ? ` · ${e.cabezas_cantidad} cabezas · ${formatNum(Number(e.cabezas_kg ?? 0))} kg`
    : '';
  const movs: Movimiento[] = [{
    fecha: e.fecha_recepcion, titulo: 'Lote registrado', detalle: `${e.cantidad_canales} canales${origen}${cabezas}`, usuario: e.capturado_por ?? null,
  }];
  (cambios ?? []).forEach(c => {
    const antes = (c.antes as { num_canal: number; peso: number }[] | null) ?? [];
    const despues = (c.despues as { num_canal: number; peso: number }[] | null) ?? [];
    const kgA = antes.reduce((s, p) => s + Number(p.peso || 0), 0);
    const kgD = despues.reduce((s, p) => s + Number(p.peso || 0), 0);
    movs.push({
      fecha: c.created_at,
      titulo: 'Canales editados',
      detalle: `${antes.length} → ${despues.length} canales · ${formatNum(kgA)} → ${formatNum(kgD)} kg`,
      usuario: c.usuario_nombre ?? null,
    });
  });
  (procs ?? []).forEach(p => movs.push({
    fecha: p.finalizado_at,
    titulo: 'Despiece de periodo',
    detalle: `${formatNum(Number(p.peso_padre_kg))} kg de canal → ${textoCortes(cortesDe.get(p.id) ?? [])}`,
    usuario: p.usuario_nombre ?? null,
  }));
  (ajs ?? []).forEach(a => {
    const antes = cortesAntes(a).map(c => ({ nombre: nombrePorId.get(c.producto_id) ?? 'Sin producto', kg: Number(c.peso_obtenido || 0) }));
    const eliminado = a.tipo === 'eliminacion';
    movs.push({
      fecha: a.created_at,
      titulo: eliminado ? 'Periodo eliminado' : 'Periodo ajustado',
      detalle: eliminado
        ? `Cortes: ${textoCortes(antes)} | Motivo: ${a.motivo}`
        : `Antes: ${textoCortes(antes)} | Ahora: ${textoCortes(cortesDe.get(a.proceso_id) ?? [])} | Motivo: ${a.motivo}`,
      usuario: a.usuario_nombre ?? null,
    });
  });

  return movs.sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());
}

// Totales de canal, kg y merma de uno o varios lotes
type LoteResumen = {
  id: string; cantidad_canales: number; peso_total_lote: number;
  canales_nacionales?: number | null; canales_extranjeros?: number | null;
  cabezas_cantidad?: number | null; cabezas_kg?: number | null;
};

export async function resumenLotes(lotes: LoteResumen[]): Promise<ResumenLote> {
  const ids = lotes.map(l => l.id);
  const resumen: ResumenLote = {
    canales: lotes.reduce((s, l) => s + (l.cantidad_canales || 0), 0),
    nacionales: lotes.reduce((s, l) => s + (l.canales_nacionales || 0), 0),
    extranjeros: lotes.reduce((s, l) => s + (l.canales_extranjeros || 0), 0),
    cabezas: lotes.reduce((s, l) => s + (l.cabezas_cantidad || 0), 0),
    kgCabezas: lotes.reduce((s, l) => s + Number(l.cabezas_kg || 0), 0),
    kgCanal: 0, kgCortes: 0, merma: 0,
  };
  if (ids.length === 0) return resumen;

  const [{ data: cortes }, { data: procs }] = await Promise.all([
    supabase.from('despiece_lote').select('peso_obtenido').in('lote_id', ids),
    supabase.from('procesos_despiece').select('peso_padre_kg').in('lote_id', ids).eq('estado', 'finalizado'),
  ]);
  resumen.kgCanal = lotes.reduce((s, l) => s + Number(l.peso_total_lote || 0), 0);
  resumen.kgCortes = (cortes ?? []).reduce((s, c) => s + Number(c.peso_obtenido || 0), 0);
  const kgProcesado = (procs ?? []).reduce((s, p) => s + Number(p.peso_padre_kg || 0), 0);
  resumen.merma = Math.max(0, kgProcesado - resumen.kgCortes);
  return resumen;
}

// ---------- Excel ----------

// Colores de la app (tema claro, ver lib/preciosExcel.ts y ThemeContext)
const COLOR = {
  acento: 'FF170C79',
  fondo: 'FFEFE3CA',
  tarjeta: 'FFFFFFFF',
  zebra: 'FFF7F1E3',
  borde: 'FFCCCCCC',
  suave: 'FF666666',
  texto: 'FF1F2933',
};

const bytesABase64 = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};

interface Hoja {
  nombre: string;
  titulo: string;
  subtitulo: string;
  columnas: { titulo: string; ancho: number; formato?: string }[];
  filas: (string | number | Date)[][];
  // Opcionales: logo en base64 (PNG) y pares etiqueta/valor de resumen
  logo?: string;
  resumen?: [string, number][];
}

const relleno = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
const bordeFino = () => {
  const l = { style: 'thin' as const, color: { argb: COLOR.borde } };
  return { top: l, bottom: l, left: l, right: l };
};

function escribirHoja(libro: ExcelJS.Workbook, h: Hoja) {
  const ws = libro.addWorksheet(h.nombre, { views: [{ showGridLines: false }] });
  h.columnas.forEach((c, i) => { ws.getColumn(i + 1).width = c.ancho; });
  const ultima = h.columnas.length;

  if (h.logo) {
    // Banner de color de acento de tres filas, con el logo a la izquierda y el título a la derecha
    for (let f = 1; f <= 3; f++) {
      ws.getRow(f).height = 30;
      for (let c = 1; c <= ultima; c++) ws.getRow(f).getCell(c).fill = relleno(COLOR.acento);
    }
    const idLogo = libro.addImage({ base64: h.logo, extension: 'png' });
    ws.addImage(idLogo, { tl: { col: 0, row: 0 }, ext: { width: 90, height: 90 }, editAs: 'oneCell' });
    ws.mergeCells(1, 2, 3, ultima);
    const titulo = ws.getCell(1, 2);
    titulo.value = h.titulo;
    titulo.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
    titulo.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  } else {
    // Sin logo: título sobre fondo beige
    const titulo = ws.addRow([h.titulo]);
    titulo.height = 30;
    titulo.getCell(1).font = { bold: true, size: 16, color: { argb: COLOR.acento } };
    ws.mergeCells(1, 1, 1, ultima);
  }
  const sub = ws.addRow([h.subtitulo]);
  sub.getCell(1).font = { size: 10, color: { argb: COLOR.suave } };
  ws.mergeCells(sub.number, 1, sub.number, ultima);
  if (!h.logo) [1, 2].forEach(r => { for (let c = 1; c <= ultima; c++) ws.getRow(r).getCell(c).fill = relleno(COLOR.fondo); });

  // Resumen: pares etiqueta/valor debajo del subtítulo
  h.resumen?.forEach(([etiqueta, valor]) => {
    const r = ws.addRow([etiqueta, valor]);
    r.getCell(1).font = { bold: true, color: { argb: COLOR.acento } };
    r.getCell(2).font = { bold: true, color: { argb: COLOR.texto } };
    r.getCell(2).alignment = { horizontal: 'left' };
  });
  ws.addRow([]);
  const filaEncabezado = ws.rowCount + 1;

  // Encabezados de columna
  const enc = ws.addRow(h.columnas.map(c => c.titulo));
  enc.height = 22;
  enc.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = relleno(COLOR.acento);
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = bordeFino();
  });

  // Filas con bandas alternas y bordes finos
  h.filas.forEach((f, idx) => {
    const row = ws.addRow(f);
    row.eachCell((cell, colNumber) => {
      cell.font = { size: 10, color: { argb: COLOR.texto } };
      cell.fill = relleno(idx % 2 ? COLOR.zebra : COLOR.tarjeta);
      cell.alignment = { vertical: 'top', wrapText: true };
      cell.border = bordeFino();
      const formato = h.columnas[colNumber - 1]?.formato;
      if (formato) cell.numFmt = formato;
    });
  });

  // La cabecera de columnas queda fija al desplazarse
  ws.views = [{ showGridLines: false, state: 'frozen', ySplit: filaEncabezado }];
  return ws;
}

// Web: descarga directa. Nativo: guarda el archivo y abre el menú para compartirlo.
async function guardarLibro(hojas: Hoja[], nombreArchivo: string) {
  const libro = new ExcelJS.Workbook();
  hojas.forEach(h => escribirHoja(libro, h));
  const bytes = new Uint8Array(await libro.xlsx.writeBuffer() as ArrayBuffer);

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type: MIME_XLSX }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.click();
    URL.revokeObjectURL(url);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${nombreArchivo}`;
  await FileSystem.writeAsStringAsync(uri, bytesABase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
  await Sharing.shareAsync(uri, { mimeType: MIME_XLSX, UTI: 'org.openxmlformats.spreadsheetml.sheet', dialogTitle: nombreArchivo });
}

const FORMATO_FECHA = 'dd/mm/yyyy hh:mm';
const FORMATO_KG = '#,##0.00';
const COLUMNAS_MOVIMIENTOS: Hoja['columnas'] = [
  { titulo: 'Fecha del movimiento', ancho: 20, formato: FORMATO_FECHA },
  { titulo: 'Sucursal', ancho: 22 },
  { titulo: 'Lote', ancho: 22 },
  { titulo: 'Movimiento', ancho: 22 },
  { titulo: 'Realizado por', ancho: 24 },
  { titulo: 'Detalle', ancho: 70 },
];

const filaMovimiento = (sucursal: string, referencia: string, m: Movimiento) =>
  [new Date(m.fecha), sucursal, referencia, m.titulo, m.usuario ?? '—', m.detalle.replace(/\n/g, ' | ')];

const nombreSeguro = (s: string) => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
const fechaCorta = (f: string) => new Date(f).toLocaleDateString('es-CO');

// Excel de un lote de entrada: una hoja con todos sus movimientos
export async function exportarLoteExcel(e: LoteEntrada) {
  const sucursal = e.sucursales?.nombre ?? 'Sin sucursal';
  const movs = await fetchMovimientosLote(e);
  const referencia = `Lote ${fechaCorta(e.fecha_recepcion)}`;
  await guardarLibro([{
    nombre: 'Movimientos',
    titulo: 'Historial de movimientos',
    subtitulo: `${sucursal} · Recepción ${fechaCorta(e.fecha_recepcion)} · ${e.cantidad_canales} canales`,
    columnas: COLUMNAS_MOVIMIENTOS,
    filas: movs.map(m => filaMovimiento(sucursal, referencia, m)),
  }], `lote_${e.id.slice(0, 8)}.xlsx`);
}

// Excel de un lote preliminar: movimientos de todos sus lotes de entrada + resumen por sucursal
export async function exportarPreliminarExcel(
  preliminar: { id: string; fecha_compra: string; cantidad_cerdo_en_pie: number },
  entradas: LoteEntrada[],
) {
  const movimientos: [string, string, Movimiento][] = [];
  const porSucursal = new Map<string, LoteEntrada[]>();
  for (const e of entradas) {
    const sucursal = e.sucursales?.nombre ?? 'Sin sucursal';
    porSucursal.set(sucursal, [...(porSucursal.get(sucursal) ?? []), e]);
    const referencia = `Lote ${fechaCorta(e.fecha_recepcion)}`;
    (await fetchMovimientosLote(e)).forEach(m => movimientos.push([sucursal, referencia, m]));
  }
  movimientos.sort((a, b) => new Date(a[2].fecha).getTime() - new Date(b[2].fecha).getTime());

  const filasResumen: (string | number)[][] = [];
  for (const [sucursal, lotes] of porSucursal) {
    const r = await resumenLotes(lotes);
    filasResumen.push([sucursal, lotes.length, r.canales, r.nacionales, r.extranjeros, r.cabezas, r.kgCabezas, r.kgCanal, r.kgCortes, r.merma]);
  }
  const subtitulo = `Compra ${fechaCorta(preliminar.fecha_compra)} · ${preliminar.cantidad_cerdo_en_pie} cerdos en pie`;

  await guardarLibro([
    {
      nombre: 'Movimientos',
      titulo: 'Historial de movimientos del lote preliminar',
      subtitulo,
      columnas: COLUMNAS_MOVIMIENTOS,
      filas: movimientos.map(([s, ref, m]) => filaMovimiento(s, ref, m)),
    },
    {
      nombre: nombreSeguro('Resumen por sucursal'),
      titulo: 'Resumen por sucursal',
      subtitulo,
      columnas: [
        { titulo: 'Sucursal', ancho: 24 },
        { titulo: 'Lotes', ancho: 10 },
        { titulo: 'Canales', ancho: 10 },
        { titulo: 'Nacionales', ancho: 12 },
        { titulo: 'Extranjeros', ancho: 12 },
        { titulo: 'Cabezas (unid.)', ancho: 14 },
        { titulo: 'Cabezas (kg)', ancho: 14, formato: FORMATO_KG },
        { titulo: 'Kg canal', ancho: 14, formato: FORMATO_KG },
        { titulo: 'Kg despiezados', ancho: 16, formato: FORMATO_KG },
        { titulo: 'Merma (kg)', ancho: 14, formato: FORMATO_KG },
      ],
      filas: filasResumen,
    },
  ], `preliminar_${preliminar.id.slice(0, 8)}.xlsx`);
}

// ---------- Reporte de lotes de entrada por periodo (Excel y PDF) ----------

export interface FilaPeriodo {
  fecha: string;
  sucursal: string;
  movimiento: string;
  usuario: string;
  detalle: string;
}

const textoPeriodo = (desde: string, hasta: string) =>
  `Del ${desde.split('-').reverse().join('/')} al ${hasta.split('-').reverse().join('/')}`;

// Movimientos de los lotes de entrada cuya fecha de movimiento cae dentro del periodo (AAAA-MM-DD, inclusive)
export async function fetchMovimientosPeriodo(desde: string, hasta: string): Promise<FilaPeriodo[]> {
  const inicio = new Date(`${desde}T00:00:00`);
  const fin = new Date(`${hasta}T23:59:59.999`);
  // Un movimiento no puede ser anterior a la recepción del lote: se omiten los lotes recibidos después del periodo
  const { data, error } = await supabase
    .from('lotes_entrada')
    .select('*, sucursales(nombre)')
    .lte('fecha_recepcion', fin.toISOString());
  if (error) throw new Error(error.message);

  const filas: FilaPeriodo[] = [];
  for (const e of (data as LoteEntrada[]) ?? []) {
    const sucursal = e.sucursales?.nombre ?? 'Sin sucursal';
    for (const m of await fetchMovimientosLote(e)) {
      const t = new Date(m.fecha);
      if (t >= inicio && t <= fin) {
        filas.push({ fecha: m.fecha, sucursal, movimiento: m.titulo, usuario: m.usuario ?? '—', detalle: m.detalle });
      }
    }
  }
  return filas.sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());
}

const COLUMNAS_PERIODO: Hoja['columnas'] = [
  { titulo: 'Fecha del movimiento', ancho: 20, formato: FORMATO_FECHA },
  { titulo: 'Sucursal', ancho: 22 },
  { titulo: 'Movimiento', ancho: 24 },
  { titulo: 'Realizado por', ancho: 24 },
  { titulo: 'Detalle', ancho: 70 },
];

export async function exportarPeriodoExcel(desde: string, hasta: string) {
  const filas = await fetchMovimientosPeriodo(desde, hasta);
  if (filas.length === 0) throw new Error('No hay movimientos de lotes de entrada en el periodo seleccionado.');
  const logo = (await logoDataUri()).split(',')[1];
  await guardarLibro([{
    nombre: 'Movimientos',
    titulo: 'Reporte de lotes de entrada',
    subtitulo: textoPeriodo(desde, hasta),
    columnas: COLUMNAS_PERIODO,
    filas: filas.map(f => [new Date(f.fecha), f.sucursal, f.movimiento, f.usuario, f.detalle.replace(/\n/g, ' | ')]),
    logo,
    resumen: [['Movimientos', filas.length], ['Sucursales', new Set(filas.map(f => f.sucursal)).size]],
  }], `lotes_${desde}_${hasta}.xlsx`);
}

const escapar = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// Barras de movimientos por día (SVG embebido, sin librerías)
function graficoPorDia(filas: FilaPeriodo[]): string {
  const conteo = new Map<string, number>();
  filas.forEach(f => {
    const dia = new Date(f.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit' });
    conteo.set(dia, (conteo.get(dia) ?? 0) + 1);
  });
  const datos = [...conteo.entries()];
  const max = Math.max(...datos.map(([, n]) => n), 1);
  const ancho = 680, alto = 180, pie = 22;
  const paso = ancho / Math.max(datos.length, 1);
  const barras = datos.map(([etiqueta, n], i) => {
    const h = ((alto - pie - 14) * n) / max;
    const x = i * paso + paso * 0.15;
    const y = alto - pie - h;
    return `<rect x="${x}" y="${y}" width="${paso * 0.7}" height="${h}" fill="#170C79"/>
      <text x="${x + paso * 0.35}" y="${y - 4}" text-anchor="middle" font-size="9" fill="#1F2933">${n}</text>
      <text x="${x + paso * 0.35}" y="${alto - 6}" text-anchor="middle" font-size="8" fill="#666">${escapar(etiqueta)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${ancho} ${alto}" width="100%" xmlns="http://www.w3.org/2000/svg">
    <line x1="0" y1="${alto - pie}" x2="${ancho}" y2="${alto - pie}" stroke="#ccc"/>${barras}</svg>`;
}

function htmlPeriodo(filas: FilaPeriodo[], desde: string, hasta: string, logo: string): string {
  const celdas = (f: FilaPeriodo) => [
    new Date(f.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }),
    f.sucursal, f.movimiento, f.usuario, f.detalle,
  ].map(v => `<td>${escapar(v)}</td>`).join('');
  const sucursales = new Set(filas.map(f => f.sucursal)).size;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { margin: 16mm; }
    body { font-family: Helvetica, Arial, sans-serif; color: #1F2933; font-size: 10px; }
    .cabecera { display: flex; align-items: center; gap: 14px; background: #170C79; color: #fff; padding: 12px 16px; border-radius: 8px; }
    .cabecera img { height: 56px; }
    .cabecera h1 { font-size: 18px; margin: 0; }
    .cabecera .sub { color: #EFE3CA; margin-top: 4px; }
    .resumen { display: flex; gap: 12px; margin: 14px 0; }
    .tarjeta { flex: 1; border: 1px solid #ccc; border-radius: 8px; padding: 10px; background: #F7F1E3; }
    .tarjeta b { display: block; font-size: 18px; color: #170C79; }
    h2 { color: #170C79; font-size: 12px; margin: 16px 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th { background: #170C79; color: #fff; text-align: left; padding: 6px; }
    td { border: 1px solid #ccc; padding: 5px; vertical-align: top; }
    tr:nth-child(even) td { background: #F7F1E3; }
  </style></head><body>
    <div class="cabecera">
      <img src="${logo}" alt="Novacarne"/>
      <div>
        <h1>Reporte de lotes de entrada</h1>
        <div class="sub">${escapar(textoPeriodo(desde, hasta))}</div>
      </div>
    </div>
    <div class="resumen">
      <div class="tarjeta">Movimientos<b>${filas.length}</b></div>
      <div class="tarjeta">Sucursales<b>${sucursales}</b></div>
    </div>
    <h2>Movimientos por día</h2>
    ${graficoPorDia(filas)}
    <h2>Detalle de movimientos</h2>
    <table>
      <thead><tr><th>Fecha del movimiento</th><th>Sucursal</th><th>Movimiento</th><th>Realizado por</th><th>Detalle</th></tr></thead>
      <tbody>${filas.map(f => `<tr>${celdas(f)}</tr>`).join('')}</tbody>
    </table>
  </body></html>`;
}

// Logo de la app como data URI para que el HTML del PDF lo muestre sin red
async function logoDataUri(): Promise<string> {
  const asset = Asset.fromModule(require('../assets/images/logo/NOVACARNE.png'));
  await asset.downloadAsync();
  const res = await fetch(asset.localUri ?? asset.uri);
  return `data:image/png;base64,${bytesABase64(new Uint8Array(await res.arrayBuffer()))}`;
}

// Web: abre el diálogo de impresión (guardar como PDF). Nativo: genera el PDF y abre el menú para compartirlo.
export async function exportarPeriodoPDF(desde: string, hasta: string) {
  // Web: la ventana se abre en el clic (antes de consultar) para que el navegador no la bloquee.
  // El reporte va en una ventana aparte, así la página de la app no se toca.
  const ventana = Platform.OS === 'web' ? window.open('', '_blank') : null;
  try {
    const filas = await fetchMovimientosPeriodo(desde, hasta);
    if (filas.length === 0) throw new Error('No hay movimientos de lotes de entrada en el periodo seleccionado.');
    const html = htmlPeriodo(filas, desde, hasta, await logoDataUri());
    if (Platform.OS === 'web') {
      if (!ventana) throw new Error('El navegador bloqueó la ventana del reporte. Permite las ventanas emergentes para este sitio.');
      ventana.document.open();
      ventana.document.write(html);
      ventana.document.close();
      const imprimir = () => {
        ventana.focus();
        ventana.print();
      };
      ventana.addEventListener('afterprint', () => ventana.close());
      if (ventana.document.readyState === 'complete') imprimir();
      else ventana.addEventListener('load', imprimir);
      return;
    }
    await exportarPeriodoPDFNativo(html, desde, hasta);
  } catch (err) {
    ventana?.close();
    throw err;
  }
}

async function exportarPeriodoPDFNativo(html: string, desde: string, hasta: string) {
  const { uri } = await Print.printToFileAsync({ html });
  const nombre = `lotes_${desde}_${hasta}.pdf`;
  const destino = `${FileSystem.cacheDirectory}${nombre}`;
  await FileSystem.moveAsync({ from: uri, to: destino });
  await Sharing.shareAsync(destino, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: nombre });
}
