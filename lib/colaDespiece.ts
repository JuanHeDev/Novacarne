// Lógica pura de la cola de despieces pendientes (sin React Native, para probarla con node --test).
import type { Registro } from '../contexts/DespieceContext';

export type SnapshotLote = { totalKg: number; usadoKg: number; totalPiezas: number; usadoPiezas: number };
export type Pendiente = {
  id: string;
  usuarioId: string;
  loteId: string;
  consumoKg: number;
  piezas: number;
  registros: Registro[];
  usuarioNombre?: string;
  finalizadoAt: string;
  rechazo?: string;
  aviso?: string; // último error del servidor que se sigue reintentando
};
export type ErrorEnvio = { code?: string; message: string } | null;

// Solo un error de la base (regla, permiso o dato) es un rechazo; red, sesión o servidor caído se reintentan
export function esRechazo(e: { code?: string }): boolean {
  return /^(P0001|42501|22|23)/.test(e.code ?? '');
}

export function aCortes(registros: Registro[]) {
  return registros.map(r => ({
    producto_id: r.productoId!,
    peso_bruto: r.peso,
    peso_tara: Number((r.peso - (r.pesoReal ?? r.peso)).toFixed(3)),
  }));
}

// Si la app se cerró a medias, lo que ya está en la cola no debe reaparecer como captura nueva
export function sinEncolados(registros: Registro[], cola: Pendiente[]): Registro[] {
  const encolados = new Set(cola.flatMap(p => p.registros.map(r => r.id)));
  return registros.filter(r => !encolados.has(r.id));
}

const delLote = (cola: Pendiente[], loteId: string, excluirId?: string) =>
  cola.filter(p => p.loteId === loteId && p.id !== excluirId);

export function kgEnCola(cola: Pendiente[], loteId: string, excluirId?: string): number {
  return delLote(cola, loteId, excluirId).reduce((s, p) => s + p.consumoKg, 0);
}

export function piezasEnCola(cola: Pendiente[], loteId: string, excluirId?: string): number {
  return delLote(cola, loteId, excluirId).reduce((s, p) => s + p.piezas, 0);
}

export async function sincronizar(
  cola: Pendiente[],
  usuarioId: string,
  enviar: (p: Pendiente) => Promise<ErrorEnvio>,
): Promise<Pendiente[]> {
  const restantes: Pendiente[] = [];
  let sinRed = false;
  for (const p of cola) {
    if (sinRed || p.rechazo || p.usuarioId !== usuarioId) { restantes.push(p); continue; }
    const error = await enviar(p);
    if (!error) continue;
    if (esRechazo(error)) restantes.push({ ...p, rechazo: error.message });
    else {
      // Sin código = no hubo respuesta: no tiene caso intentar los siguientes
      sinRed = !error.code;
      restantes.push({ ...p, aviso: error.code ? error.message : undefined });
    }
  }
  return restantes;
}
