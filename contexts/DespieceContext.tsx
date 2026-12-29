import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { sinEncolados } from '../lib/colaDespiece';
import { leerCola } from '../lib/envioDespiece';
import { cargarEstado, guardarEstado } from '../lib/persistencia';
import { supabase } from '../lib/supabase';

export type CorteTara = {
  nombre: string;
  peso: number;
  cantidad: number;
};

export type Registro = {
  id: string;
  categoria: string;
  corte: string;
  productoId?: string;
  peso: number;
  tara?: CorteTara;
  pesoReal: number;
};

type DespieceContextType = {
  // Se conserva aunque getSession() no responda sin red
  userId: string | null;
  registros: Registro[];
  agregarRegistro: (registro: Registro) => void;
  actualizarRegistro: (id: string, registro: Registro) => void;
  eliminarRegistro: (id: string) => void;
  resetRegistros: () => void;
};

const DespieceContext = createContext<DespieceContextType | undefined>(undefined);

const CLAVE_PREFIJO = 'novacarne_despiece_';

export function DespieceProvider({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<Record<string, Registro[]>>({});
  const [userId, setUserId] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user?.id ?? null);
      setListo(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let activo = true;
    Promise.all([cargarEstado<Registro[]>(CLAVE_PREFIJO + userId), leerCola()]).then(([persistido, cola]) => {
      if (!activo || !persistido) return;
      setSessions(prev => ({ ...prev, [userId]: sinEncolados(persistido, cola) }));
    });
    return () => {
      activo = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || !listo) return;
    const actuales = sessions[userId];
    if (!actuales) return;
    guardarEstado(CLAVE_PREFIJO + userId, actuales);
  }, [sessions, userId, listo]);

  const registros: Registro[] = userId ? sessions[userId] ?? [] : [];

  function agregarRegistro(registro: Registro) {
    if (!userId) return;
    setSessions(prev => ({
      ...prev,
      [userId]: [...(prev[userId] ?? []), registro],
    }));
  }

  function actualizarRegistro(id: string, registro: Registro) {
    if (!userId) return;
    setSessions(prev => ({
      ...prev,
      [userId]: (prev[userId] ?? []).map(r => r.id === id ? { ...registro, id } : r),
    }));
  }

  function eliminarRegistro(id: string) {
    if (!userId) return;
    setSessions(prev => ({
      ...prev,
      [userId]: (prev[userId] ?? []).filter(r => r.id !== id),
    }));
  }

  function resetRegistros() {
    if (!userId) return;
    setSessions(prev => ({ ...prev, [userId]: [] }));
  }

  return (
    <DespieceContext.Provider value={{ userId, registros, agregarRegistro, actualizarRegistro, eliminarRegistro, resetRegistros }}>
      {children}
    </DespieceContext.Provider>
  );
}

export function useDespiece() {
  const ctx = useContext(DespieceContext);
  if (!ctx) throw new Error('useDespiece must be used within a DespieceProvider');
  return ctx;
}
