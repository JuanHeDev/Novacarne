export interface Preliminar {
  id: string;
  cantidad_cerdo_en_pie: number;
  peso_total_granja: number;
  costo_unitario: number;
  peso_promedio_pie: number;
  costo_total_lote: number;
  fecha_compra: string;
}

export interface LoteEntrada {
  id: string;
  fecha_recepcion: string;
  cantidad_canales: number;
  peso_total_lote: number;
  proveedor: string | null;
  notas: string | null;
  sucursal_id: string | null;
  sucursales?: { nombre: string } | null;
  captura_cerrada?: boolean;
  pesos_canales?: { num_canal: number; peso: number }[] | null;
  capturado_por?: string | null;
  canales_nacionales?: number | null;
  canales_extranjeros?: number | null;
  cabezas_cantidad?: number | null;
  cabezas_kg?: number | null;
}

export type PesoEditable = {
  num_canal: number;
  peso: string;
};

export const formatNum = (n: number | null | undefined, decimals = 2) => {
  if (n == null || isNaN(n)) return '0.00';
  return n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
};

export const formatFechaHora = (iso: string | null | undefined) => {
  if (!iso) return '';
  return new Date(iso).toLocaleString('es-CO', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const filtrarPeso = (text: string) => {
  const filtered = text.replace(/[^0-9.]/g, '');
  const parts = filtered.split('.');
  if (parts.length > 1) return parts[0].slice(0, 3) + '.' + parts[1].slice(0, 2);
  return parts[0].slice(0, 3);
};
