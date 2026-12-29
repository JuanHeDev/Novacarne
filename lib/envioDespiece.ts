// Cola de despieces pendientes de subir: persistencia en el dispositivo y envío a Supabase.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { aCortes, sincronizar, type ErrorEnvio, type Pendiente, type SnapshotLote } from './colaDespiece';
import { cargarEstado, guardarEstado } from './persistencia';
import { supabase } from './supabase';

const CLAVE = 'novacarne_cola_despiece'; // del dispositivo, no del usuario: bloquea el cierre de turno a todos
const INTERVALO_MS = 30_000;
const TIEMPO_ENVIO_MS = 15_000;

const oyentes = new Set<(cola: Pendiente[]) => void>();

export const claveSnapshot = (loteId: string) => `novacarne_snapshot_lote_${loteId}`;

// Lo recién subido ya está consumido: sin esto, otra caída de red mostraría kg de más
async function consumirSnapshot(p: Pendiente): Promise<void> {
  const s = await cargarEstado<SnapshotLote>(claveSnapshot(p.loteId));
  if (s) await guardarEstado(claveSnapshot(p.loteId), { ...s, usadoKg: s.usadoKg + p.consumoKg, usadoPiezas: s.usadoPiezas + p.piezas });
}

export async function leerCola(): Promise<Pendiente[]> {
  return (await cargarEstado<Pendiente[]>(CLAVE)) ?? [];
}

// Las escrituras van en fila y releen la cola: lo agregado durante un envío no se pisa
let escritura: Promise<unknown> = Promise.resolve();
function modificar(cambio: (cola: Pendiente[]) => Pendiente[]): Promise<void> {
  const siguiente = escritura.catch(() => {}).then(async () => {
    // Lectura directa: si falla, no se sobrescribe la cola como si estuviera vacía
    const guardada = await AsyncStorage.getItem(CLAVE);
    const cola = cambio(guardada ? JSON.parse(guardada) as Pendiente[] : []);
    // Sin guardarEstado: un fallo al guardar debe llegar al que llama para no perder los cortes
    await AsyncStorage.setItem(CLAVE, JSON.stringify(cola));
    oyentes.forEach(avisar => avisar(cola));
  });
  escritura = siguiente;
  return siguiente;
}

export function guardarPendiente(p: Pendiente): Promise<void> {
  const nuevo = { ...p, rechazo: undefined, aviso: undefined };
  return modificar(cola => cola.some(x => x.id === p.id) ? cola.map(x => x.id === p.id ? nuevo : x) : [...cola, nuevo]);
}

export function quitarPendiente(id: string): Promise<void> {
  return modificar(cola => cola.filter(p => p.id !== id));
}

async function enviar(p: Pendiente): Promise<ErrorEnvio> {
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), TIEMPO_ENVIO_MS);
  try {
    const { error } = await supabase.rpc('fn_registrar_despiece', {
      p_id: p.id,
      p_usuario_id: p.usuarioId,
      p_lote_id: p.loteId,
      p_consumo_kg: p.consumoKg,
      p_piezas: p.piezas,
      p_cortes: aCortes(p.registros),
      p_finalizado_at: p.finalizadoAt,
    }).abortSignal(control.signal);
    return error;
  } finally {
    clearTimeout(limite);
  }
}

async function ejecutar(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const usuarioId = data.session?.user.id;
  if (!usuarioId) return;
  const antes = await leerCola();
  if (antes.length === 0) return;
  const despues = new Map((await sincronizar(antes, usuarioId, enviar)).map(p => [p.id, p]));
  const enviados = new Set(antes.filter(p => !despues.has(p.id)).map(p => p.id));
  const rechazados = new Map(antes.filter(p => !p.rechazo && despues.get(p.id)?.rechazo).map(p => [p.id, despues.get(p.id)!.rechazo]));
  const cambio = (p: Pendiente) => {
    const d = despues.get(p.id);
    return !!d && (d.rechazo !== p.rechazo || d.aviso !== p.aviso);
  };
  if (enviados.size === 0 && !antes.some(cambio)) return;
  const avisos = new Map(antes.filter(cambio).map(p => [p.id, despues.get(p.id)!.aviso]));
  for (const p of antes) if (enviados.has(p.id)) await consumirSnapshot(p);
  await modificar(cola => cola
    .filter(p => !enviados.has(p.id))
    .map(p => avisos.has(p.id) ? { ...p, aviso: avisos.get(p.id), rechazo: rechazados.get(p.id) ?? p.rechazo } : p));
}

// Una ejecución a la vez; quien llama durante un envío espera su propio turno
let envio: Promise<void> = Promise.resolve();
export function sincronizarCola(): Promise<void> {
  envio = envio.then(ejecutar).catch(e => console.warn('No se pudo sincronizar la cola de despieces:', e));
  return envio;
}

export async function reintentar(id: string): Promise<void> {
  await modificar(cola => cola.map(p => p.id === id ? { ...p, rechazo: undefined } : p));
  await sincronizarCola();
}

export function useCola(): Pendiente[] {
  const [cola, setCola] = useState<Pendiente[]>([]);
  useEffect(() => {
    oyentes.add(setCola);
    leerCola().then(setCola);
    return () => { oyentes.delete(setCola); };
  }, []);
  return cola;
}

export function useSincronizarDespieces(): void {
  useEffect(() => {
    sincronizarCola();
    const intervalo = setInterval(sincronizarCola, INTERVALO_MS);
    const app = AppState.addEventListener('change', estado => { if (estado === 'active') sincronizarCola(); });
    return () => { clearInterval(intervalo); app.remove(); };
  }, []);
}

export function nuevoId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
}
