# Despiece sin conexión — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El cajero puede finalizar un despiece sin internet y se sube solo, una sola vez, al volver la conexión.

**Architecture:** El guardado (con o sin red) mete el despiece en una cola en AsyncStorage y la envía a una función única de la base, idempotente por id generado en el dispositivo. La lógica de la cola es pura y se prueba con `node --test`.

**Tech Stack:** Expo 56 / React Native, expo-router, supabase-js, AsyncStorage, Postgres. Node 24.

**Spec:** `docs/superpowers/specs/2026-12-29-despiece-sin-conexion-design.md`

## Global Constraints

- Sin dependencias nuevas.
- Textos de interfaz en español: "Pendiente de subir", "Reintentar", "Corregir", "Descartar".
- Fuera de alcance: ajustes de administrador sin red (siguen usando `fn_ajustar_despiece`), login sin red, abrir/recargar la web sin red.
- Un pendiente nunca se borra sin éxito del servidor o sin "Descartar" confirmado.
- Un pendiente solo lo sube la sesión de quien lo capturó.
- El servidor deduce sucursal y producto CANAL; el dispositivo no los guarda (simplifica la spec).

## Review Focus

1. La respuesta se pierde después de que el servidor guardó → el reintento responde éxito sin duplicar stock (Tarea 1).
2. Se corta la red a mitad de un guardado "con conexión" → queda pendiente, no se pierde (Tarea 2).
3. Sesión vencida (>1 h sin red) con la app abierta → finalizar sigue funcionando; el envío espera a tener sesión, no se marca rechazado (Tarea 2).
4. Se cierra la app sin red y se reabre → la pantalla de despiece entra y muestra cortes con datos guardados (Tarea 3). Con sesión ya vencida manda a login: límite conocido.
5. "Corregir" y salir sin finalizar → el pendiente sigue intacto en la cola (Tarea 4).

---

### Task 1: Función `fn_registrar_despiece`

**Files:**
- Create: `supabase/migrations/20261229000000_registrar_despiece.sql`
- Modify: `supabase/tests/despiece_stock_test.sql`

**Interfaces — Produces:** RPC `fn_registrar_despiece(p_id uuid, p_usuario_id uuid, p_lote_id uuid, p_consumo_kg numeric, p_piezas numeric, p_cortes jsonb, p_finalizado_at timestamptz) returns void`; `p_cortes` = `[{producto_id, peso_bruto, peso_tara}]`.

- [ ] **Step 1: Prueba que falla.** Al final de `despiece_stock_test.sql` (antes del `rollback`), siguiendo su estilo de cajero/turno/dispositivo: llamar la función dos veces con el mismo `p_id` y asertar (a) un solo renglón en `procesos_despiece` con ese id y estado `finalizado`, (b) el stock del corte sube una sola vez, (c) con cortes > kg disponibles lanza excepción y no queda proceso ni cortes, (d) con `p_usuario_id <> auth.uid()` lanza excepción. La prueba debe ejecutar la función con el rol `authenticated` y el `request.jwt.claims` de un cajero de la sucursal, para que aplique RLS.
- [ ] **Step 2:** `supabase db reset` y ejecutar la prueba contra la base local. Expected: FAIL `function fn_registrar_despiece does not exist`.
- [ ] **Step 3: Migración.** `security invoker` para que apliquen las políticas RLS actuales:

```sql
create or replace function public.fn_registrar_despiece(
  p_id uuid, p_usuario_id uuid, p_lote_id uuid, p_consumo_kg numeric,
  p_piezas numeric, p_cortes jsonb, p_finalizado_at timestamptz
) returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_usuario_id is distinct from auth.uid() then
    raise exception 'Este despiece lo capturó otro usuario.';
  end if;
  if exists (select 1 from procesos_despiece where id = p_id and estado = 'finalizado') then
    return;
  end if;
  insert into procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, responsable_id, estado)
  values (p_id, p_lote_id, fn_producto_canal_id(), p_piezas, p_consumo_kg, mi_sucursal_activa(), auth.uid(), 'en_proceso');
  insert into despiece_lote (proceso_id, lote_id, producto_id, peso_bruto, peso_tara)
  select p_id, p_lote_id, c.producto_id, c.peso_bruto, c.peso_tara
  from jsonb_to_recordset(p_cortes) as c(producto_id uuid, peso_bruto numeric, peso_tara numeric);
  update procesos_despiece set estado = 'finalizado', finalizado_at = p_finalizado_at where id = p_id;
end $$;
revoke all on function public.fn_registrar_despiece(uuid,uuid,uuid,numeric,numeric,jsonb,timestamptz) from public, anon;
grant execute on function public.fn_registrar_despiece(uuid,uuid,uuid,numeric,numeric,jsonb,timestamptz) to authenticated;
```

  Si `fn_producto_canal_id` no tiene `grant execute` a `authenticated`, agregarlo en la misma migración.
- [ ] **Step 4:** `supabase db reset` y repetir la prueba. Expected: termina sin excepciones.
- [ ] **Step 5:** Commit `feat: función atómica para registrar despiece`.

### Task 2: Cola de pendientes

**Files:**
- Create: `lib/colaDespiece.ts` (pura, solo `import type`), `lib/colaDespiece.test.mjs`, `lib/envioDespiece.ts` (AsyncStorage + supabase + hook)
- Modify: `app/_layout.tsx` (llamar `useSincronizarDespieces()` en `RootLayoutContent`)

**Interfaces — Produces:**

```ts
// lib/colaDespiece.ts
export type SnapshotLote = { totalKg: number; usadoKg: number; totalPiezas: number; usadoPiezas: number };
export type Pendiente = {
  id: string; usuarioId: string; loteId: string; consumoKg: number; piezas: number;
  registros: Registro[]; finalizadoAt: string; rechazo?: string;
};
export type ErrorEnvio = { code?: string; message: string } | null;
export function esRechazo(e: { code?: string }): boolean; // /^(P0001|42501|22|23)/
export function aCortes(r: Registro[]): { producto_id: string; peso_bruto: number; peso_tara: number }[];
export function kgEnCola(cola: Pendiente[], loteId: string, excluirId?: string): number;
export function piezasEnCola(cola: Pendiente[], loteId: string, excluirId?: string): number;
export function sincronizar(cola: Pendiente[], usuarioId: string, enviar: (p: Pendiente) => Promise<ErrorEnvio>): Promise<Pendiente[]>;

// lib/envioDespiece.ts
export function leerCola(): Promise<Pendiente[]>;
export function guardarPendiente(p: Pendiente): Promise<void>;   // inserta o reemplaza por id, sin `rechazo`
export function quitarPendiente(id: string): Promise<void>;
export function reintentar(id: string): Promise<void>;           // borra `rechazo` y sincroniza
export function sincronizarCola(): Promise<void>;               // una sola ejecución a la vez
export function useCola(): Pendiente[];                         // se actualiza con cada cambio
export function useSincronizarDespieces(): void;
export function nuevoId(): string;                              // uuid v4 con Math.random
```

- [ ] **Step 1: Prueba que falla** (`node:test` + `node:assert/strict`, importa `./colaDespiece.ts`), con estos casos:
  - `envío correcto quita el pendiente`: resultado `[]`.
  - `sin red lo conserva sin rechazo y no intenta los siguientes`: `enviar` devuelve `{message:'Network request failed', code:''}`; quedan 2, llamadas = 1.
  - `rechazo lo marca y sigue con el siguiente`: `{code:'P0001', message:'x'}`; `rechazo === 'x'`, llamadas = 2.
  - `un rechazado no se reintenta solo`: llamadas = 0.
  - `no envía pendientes de otro usuario`: llamadas = 0, se conservan.
  - `sesión vencida no es rechazo`: `code:'PGRST301'` → sin `rechazo`.
  - `kgEnCola suma por lote y respeta excluirId`.
  - `aCortes`: `peso 10, pesoReal 8.5` → `peso_tara === 1.5`.
- [ ] **Step 2:** `node --test lib/colaDespiece.test.mjs`. Expected: FAIL (módulo no existe).
- [ ] **Step 3: Implementar `lib/colaDespiece.ts`.** Envío en orden de captura.
- [ ] **Step 4:** `node --test lib/colaDespiece.test.mjs`. Expected: PASS.
- [ ] **Step 5: Implementar `lib/envioDespiece.ts`.**
  - Clave `novacarne_cola_despiece`, global del dispositivo (no por usuario); usa `cargarEstado`, pero escribe con `AsyncStorage.setItem` directo para que un fallo al guardar se propague (`guardarEstado` lo ignora).
  - Toda escritura relee la cola antes de modificar: lo agregado durante un envío no se pisa.
  - `sincronizarCola`: usuario de `supabase.auth.getSession()`; sin sesión no hace nada. RPC con `.abortSignal(controller.signal)`, 15 s.
  - `useSincronizarDespieces`: al montar, al volver a `active` (AppState) y cada 30 s.
- [ ] **Step 6:** `npx tsc --noEmit`. Expected: sin errores nuevos. Commit `feat: cola de despieces pendientes`.

### Task 3: Finalizar sin conexión

**Files:**
- Modify: `app/entradas/despiece.tsx`, `lib/perfil.ts`, `contexts/DespieceContext.tsx` (exponer `userId: string | null`)

**Interfaces — Consumes:** Task 2. **Produces:** claves `novacarne_snapshot_lote_<loteId>` (`SnapshotLote`), `novacarne_productos_despiece`, `novacarne_perfil_<userId>`.

- [ ] **Step 1: Cache.** `getPerfil` guarda el perfil y lo usa si la consulta falla (si no, el guard de Entradas expulsa sin red). `fetchProductos` igual con el catálogo. `leerCanalesLote` guarda el `SnapshotLote` al leer bien y lo usa si falla por red (`!esRechazo(error)`); llamarlo también al montar la pantalla. Sin snapshot: mensaje "Sin conexión y no hay datos guardados de este lote.".
- [ ] **Step 2: Disponibles.** `leerCanalesLote` suma `kgEnCola` y `piezasEnCola` a lo usado.
- [ ] **Step 3: Guardar.** En `guardarDespieceEnBD`, la rama no-ajuste reemplaza perfil/CANAL/tres inserts por: validaciones actuales → `guardarPendiente` (usuario = `userId` del contexto, no `getSession`) → `await sincronizarCola()`. Si el pendiente ya no está: éxito normal. Si sigue sin `rechazo`: éxito con aviso "Pendiente de subir". Si tiene `rechazo`: `quitarPendiente`, devolver el motivo y conservar los cortes en pantalla (con red, el comportamiento es el de hoy). Si `guardarPendiente` falla, no limpiar los cortes.
- [ ] **Step 4: Bloqueo.** Si hay un pendiente del lote activo (y no es el que se corrige), mostrar "Este lote tiene un despiece pendiente de subir." y ocultar la captura, como hace `loteCerrado`.
- [ ] **Step 5:** `npx tsc --noEmit` y `npm run lint`. Expected: sin errores nuevos. Commit `feat: finalizar despiece sin conexión`.

### Task 4: Pendientes en pantalla y bloqueos

**Files:**
- Create: `components/PendientesDespiece.tsx`
- Modify: `app/entradas/index.tsx`, `app/entradas/despiece.tsx`, `app/caja/punto-venta.tsx`, `docs/pruebas-manuales-despiece.md`

**Interfaces — Consumes:** `useCola`, `reintentar`, `quitarPendiente`, `kgEnCola`. Parámetro de ruta `/entradas/despiece?corregir=<id>&lote=<loteId>`.

- [ ] **Step 1: Componente.** Una tarjeta por pendiente: kg, hora, "Pendiente de subir" o el motivo del rechazo. Con rechazo: Reintentar, Corregir, Descartar. Descartar usa `AppModal` listando cada corte con su peso antes de confirmar. Pendientes de otro usuario: solo "Pendiente de otro usuario", sin botones. Se muestra en Entradas.
- [ ] **Step 2: Corregir.** En `despiece.tsx`, como el modo ajuste: carga `registros` del pendiente, al finalizar reutiliza su `id` y lo excluye de disponibles; salir sin finalizar hace `resetRegistros` y deja la cola intacta. Aquí, si vuelve a ser rechazado, se conserva en la cola (no `quitarPendiente`) con los datos nuevos. El botón se deshabilita si hay cortes capturados de otro lote.
- [ ] **Step 3: Bloqueos.** `index.tsx`: la detección de lote pendiente suma `kgEnCola` a `usadosKg`; "Finalizar lote" falla con "Hay despieces pendientes de subir." si el lote tiene alguno. `punto-venta.tsx` `cerrarTurno`: si `leerCola()` no está vacía, no llamar la RPC y mostrar "Hay despieces pendientes de subir en este dispositivo.".
- [ ] **Step 4: Pruebas manuales.** Agregar sección "Sin conexión": modo avión y finalizar; reabrir la app sin red; reconectar y verificar un solo proceso en la base; rechazo por kg consumidos desde otro dispositivo, y los tres botones; cierre de turno y "Finalizar lote" bloqueados.
- [ ] **Step 5:** `npx tsc --noEmit`, `npm run lint`, `node --test lib/colaDespiece.test.mjs`. Expected: sin errores nuevos, pruebas PASS. Ejecutar la sección manual. Commit `feat: pendientes de despiece en pantalla y bloqueos`.

**Despliegue:** aplicar la migración en Supabase antes de publicar la app; el nuevo guardado depende de ella.
