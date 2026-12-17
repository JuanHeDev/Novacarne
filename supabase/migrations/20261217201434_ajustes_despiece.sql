-- Ajuste y eliminación de periodos de despiece (solo administrador), con bitácora.
-- Al ajustar: se revierte el efecto de stock del periodo anterior, se reemplazan los cortes
-- y se vuelve a finalizar: el trigger fn_finalizar_despiece valida kg, merma, stock y turno.

create table if not exists public.ajustes_despiece (
  id uuid primary key default gen_random_uuid(),
  proceso_id uuid not null,
  lote_id uuid,
  tipo text not null check (tipo in ('modificacion', 'eliminacion')),
  usuario_id uuid references public.perfiles(id),
  motivo text not null,
  antes jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.ajustes_despiece enable row level security;

create policy ajustes_despiece_select on public.ajustes_despiece
  for select to authenticated using (public.es_admin());

-- Reversa del efecto en stock y kardex de un periodo finalizado (interna, la llaman las funciones de abajo)
create or replace function public.fn_revertir_despiece(p_proceso_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_proc public.procesos_despiece%rowtype;
  v_canal uuid := public.fn_producto_canal_id();
  v_sucursal uuid;
  v_turno uuid;
  v_obtenido numeric;
  c record;
begin
  select * into v_proc from public.procesos_despiece where id = p_proceso_id for update;
  if not found then raise exception 'El proceso de despiece no existe.'; end if;
  if v_proc.estado <> 'finalizado' then raise exception 'Solo se ajustan o eliminan despiece finalizados.'; end if;

  select le.sucursal_id into v_sucursal from public.lotes_entrada le where le.id = v_proc.lote_id;
  select t.id into v_turno from public.turnos t
  where t.sucursal_id = v_sucursal and t.estado = 'abierto'
  order by t.fecha_apertura desc limit 1;
  if v_turno is null then raise exception 'No hay un turno abierto en la sucursal. Abre un turno antes de ajustar o eliminar.'; end if;

  select coalesce(sum(peso_obtenido), 0) into v_obtenido from public.despiece_lote where proceso_id = p_proceso_id;

  -- Cortes: se quitan del stock lo que entró
  for c in select producto_id, peso_obtenido from public.despiece_lote where proceso_id = p_proceso_id loop
    update public.stock_sucursal set stock_actual = stock_actual - c.peso_obtenido
    where sucursal_id = v_sucursal and producto_id = c.producto_id;
    insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
    values (c.producto_id, v_sucursal, -c.peso_obtenido, 'ajuste', v_turno, p_proceso_id);
  end loop;

  -- Canal: se regresan las piezas descontadas y se revierte la merma del kardex
  update public.stock_sucursal set stock_actual = stock_actual + v_proc.cantidad_padre_usada
  where sucursal_id = v_sucursal and producto_id = v_canal;
  insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
  values (v_canal, v_sucursal, v_proc.cantidad_padre_usada, 'ajuste', v_turno, p_proceso_id);
  insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
  values (v_canal, v_sucursal, -round(v_proc.peso_padre_kg - v_obtenido, 3), 'ajuste', v_turno, p_proceso_id);

  return jsonb_build_object(
    'proceso', to_jsonb(v_proc),
    'cortes', coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at) from public.despiece_lote d where d.proceso_id = p_proceso_id), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.fn_revertir_despiece(uuid) from public, anon, authenticated;

-- Ajuste: revierte, reemplaza cortes y vuelve a finalizar (el trigger valida todo lo demás)
create or replace function public.fn_ajustar_despiece(
  p_proceso_id uuid,
  p_cortes jsonb,
  p_consumo_kg numeric,
  p_piezas numeric,
  p_motivo text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antes jsonb;
  v_lote uuid;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede ajustar despieces.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo del ajuste.'; end if;
  if jsonb_array_length(coalesce(p_cortes, '[]'::jsonb)) = 0 then raise exception 'El ajuste debe tener al menos un corte.'; end if;

  v_antes := public.fn_revertir_despiece(p_proceso_id);
  select lote_id into v_lote from public.procesos_despiece where id = p_proceso_id;

  delete from public.despiece_lote where proceso_id = p_proceso_id;
  update public.procesos_despiece set estado = 'en_proceso', finalizado_at = null where id = p_proceso_id;

  insert into public.despiece_lote (proceso_id, lote_id, producto_id, peso_bruto, peso_tara)
  select p_proceso_id, v_lote, (x->>'producto_id')::uuid, (x->>'peso_bruto')::numeric, (x->>'peso_tara')::numeric
  from jsonb_array_elements(p_cortes) x;

  -- Al pasar a finalizado el trigger valida kg de canal, merma, stock y turno
  update public.procesos_despiece
  set peso_padre_kg = p_consumo_kg, cantidad_padre_usada = p_piezas, estado = 'finalizado', finalizado_at = now()
  where id = p_proceso_id;

  insert into public.ajustes_despiece (proceso_id, lote_id, tipo, usuario_id, motivo, antes)
  values (p_proceso_id, v_lote, 'modificacion', auth.uid(), trim(p_motivo), v_antes);
end;
$$;

revoke all on function public.fn_ajustar_despiece(uuid, jsonb, numeric, numeric, text) from public, anon;
grant execute on function public.fn_ajustar_despiece(uuid, jsonb, numeric, numeric, text) to authenticated;

-- Eliminación: revierte el stock y borra el periodo; la bitácora conserva lo eliminado
create or replace function public.fn_eliminar_despiece(p_proceso_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antes jsonb;
  v_lote uuid;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede eliminar despieces.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo de la eliminación.'; end if;

  v_antes := public.fn_revertir_despiece(p_proceso_id);
  select lote_id into v_lote from public.procesos_despiece where id = p_proceso_id;

  delete from public.despiece_lote where proceso_id = p_proceso_id;
  delete from public.procesos_despiece where id = p_proceso_id;

  insert into public.ajustes_despiece (proceso_id, lote_id, tipo, usuario_id, motivo, antes)
  values (p_proceso_id, v_lote, 'eliminacion', auth.uid(), trim(p_motivo), v_antes);
end;
$$;

revoke all on function public.fn_eliminar_despiece(uuid, text) from public, anon;
grant execute on function public.fn_eliminar_despiece(uuid, text) to authenticated;
