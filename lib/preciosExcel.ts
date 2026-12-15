import ExcelJS from 'exceljs/dist/exceljs.min.js';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Asset } from 'expo-asset';
import { Platform } from 'react-native';

export const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NOMBRE_ARCHIVO = 'precios_productos.xlsx';
const FILA_ENCABEZADO = 5;

// Colores del tema claro (ThemeContext)
const COLOR_ACENTO = 'FF170C79';
const COLOR_FONDO = 'FFEFE3CA';
const COLOR_TARJETA = 'FFFFFFFF';
const COLOR_BORDE = 'FFCCCCCC';
const COLOR_TEXTO_SUAVE = 'FF666666';

export interface ProductoPrecio {
  id: string;
  codigo: string;
  nombre: string;
  categoria: string;
  unidad_medida: string;
  precio_venta: number;
}

export interface CambioLeido {
  codigo: string;
  precio_venta: number;
}

export interface CambioPrecio {
  id: string;
  precio_venta: number;
}

const bytesABase64 = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
};

const base64ABytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));

async function logoBase64(): Promise<string> {
  const asset = Asset.fromModule(require('../assets/images/logo/NOVACARNE.png'));
  await asset.downloadAsync();
  const res = await fetch(asset.localUri ?? asset.uri);
  return bytesABase64(new Uint8Array(await res.arrayBuffer()));
}

const relleno = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const borde = (): Partial<ExcelJS.Borders> => {
  const lado: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: COLOR_BORDE } };
  return { top: lado, bottom: lado, left: lado, right: lado };
};

async function construirLibro(productos: ProductoPrecio[]): Promise<ExcelJS.Workbook> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'Novacarne';
  const ws = libro.addWorksheet('Precios', { views: [{ state: 'frozen', ySplit: FILA_ENCABEZADO }] });

  [14, 38, 16, 10, 18].forEach((ancho, i) => { ws.getColumn(i + 1).width = ancho; });

  // Banner con logo y título
  const idLogo = libro.addImage({ base64: await logoBase64(), extension: 'png' });
  for (let f = 1; f <= 3; f++) {
    ws.getRow(f).height = 30;
    for (let c = 1; c <= 5; c++) ws.getCell(f, c).fill = relleno(COLOR_ACENTO);
  }
  ws.addImage(idLogo, { tl: { col: 0, row: 0 }, ext: { width: 90, height: 90 }, editAs: 'oneCell' });
  ws.mergeCells('B1:E3');
  const titulo = ws.getCell('B1');
  titulo.value = 'NOVACARNE · Lista de precios de venta';
  titulo.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
  titulo.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Encabezados
  const encabezados = ['Código', 'Nombre', 'Categoría', 'Unidad', 'Precio de venta'];
  const filaEnc = ws.getRow(FILA_ENCABEZADO);
  filaEnc.values = encabezados;
  filaEnc.height = 22;
  filaEnc.eachCell(celda => {
    celda.fill = relleno(COLOR_ACENTO);
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celda.alignment = { vertical: 'middle', horizontal: 'center' };
    celda.border = borde();
  });

  // Filas de productos con franjas alternas
  productos.forEach((p, i) => {
    const fila = ws.getRow(FILA_ENCABEZADO + 1 + i);
    fila.values = [p.codigo, p.nombre, p.categoria, p.unidad_medida, p.precio_venta];
    fila.eachCell((celda, col) => {
      celda.fill = relleno(i % 2 === 0 ? COLOR_FONDO : COLOR_TARJETA);
      celda.border = borde();
      celda.alignment = { vertical: 'middle' };
      if (col === 1) {
        celda.font = { bold: true, color: { argb: COLOR_ACENTO } };
        celda.alignment = { vertical: 'middle', horizontal: 'center' };
      }
      if (col === 5) {
        celda.numFmt = '"$"#,##0.00';
        celda.font = { bold: true, color: { argb: COLOR_ACENTO } };
        celda.alignment = { vertical: 'middle', horizontal: 'right' };
      }
    });
  });

  if (productos.length) {
    ws.autoFilter = { from: { row: FILA_ENCABEZADO, column: 1 }, to: { row: FILA_ENCABEZADO + productos.length, column: 5 } };
  }
  return libro;
}

// Descarga (web) o comparte (nativo) un .xlsx con formato de la app.
export async function exportarPrecios(productos: ProductoPrecio[]) {
  const libro = await construirLibro([...productos].sort((a, b) => a.codigo.localeCompare(b.codigo)));
  const bytes = new Uint8Array(await libro.xlsx.writeBuffer() as ArrayBuffer);

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type: MIME_XLSX }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = NOMBRE_ARCHIVO;
    enlace.click();
    URL.revokeObjectURL(url);
    return;
  }

  const uri = `${FileSystem.cacheDirectory}${NOMBRE_ARCHIVO}`;
  await FileSystem.writeAsStringAsync(uri, bytesABase64(bytes), { encoding: FileSystem.EncodingType.Base64 });
  await Sharing.shareAsync(uri, { mimeType: MIME_XLSX, UTI: 'org.openxmlformats.spreadsheetml.sheet', dialogTitle: 'Precios de productos' });
}

// Lee el .xlsx elegido. Devuelve los cambios válidos y una lista de errores por fila.
export async function leerPreciosExcel(asset: { uri: string; file?: Blob }): Promise<{ cambios: CambioLeido[]; errores: string[] }> {
  const bytes = Platform.OS === 'web' && asset.file
    ? new Uint8Array(await asset.file.arrayBuffer())
    : base64ABytes(await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 }));

  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(bytes.buffer as ArrayBuffer);
  const ws = libro.worksheets[0];

  // Localiza la fila de encabezados (la columna Código) para tolerar cambios de formato
  let filaEnc = 0;
  for (let f = 1; f <= Math.min(ws.rowCount, 20) && !filaEnc; f++) {
    if (String(ws.getCell(f, 1).text).trim() === 'Código') filaEnc = f;
  }
  if (!filaEnc) throw new Error('El archivo no tiene una columna "Código".');

  const cambios: CambioLeido[] = [];
  const errores: string[] = [];

  for (let f = filaEnc + 1; f <= ws.rowCount; f++) {
    const texto = String(ws.getCell(f, 1).text).trim();
    const valor = ws.getCell(f, 5).value;
    if (!texto && (valor === null || valor === undefined || valor === '')) continue;

    // Excel puede quitar los ceros iniciales (1 en vez de 001)
    const codigo = /^\d{1,3}$/.test(texto) ? texto.padStart(3, '0') : texto;
    const crudo = typeof valor === 'object' && valor !== null && 'result' in valor ? valor.result : valor;
    const precio = typeof crudo === 'number' ? crudo : Number(String(crudo ?? '').replace(',', '.'));

    if (!/^\d{3}$/.test(codigo)) errores.push(`Fila ${f}: código inválido "${texto}"`);
    else if (!Number.isFinite(precio) || precio < 0) errores.push(`Fila ${f}: precio inválido`);
    else cambios.push({ codigo, precio_venta: Math.round(precio * 100) / 100 });
  }

  return { cambios, errores };
}
