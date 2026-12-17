-- Cierre de captura de un lote de entrada: a partir de ahí no se modifica nada del lote
-- (ni canales, ni despieces nuevos, ni ajustes o eliminaciones de periodos).

alter table public.lotes_entrada
  add column if not exists captura_cerrada boolean not null default false;

-- Cierra la captura del lote (solo administrador). Es irreversible desde la app.
create or replace function public.fn_cerrar_captura_lote(p_lote_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede cerrar la captura de un lote.'; end if;
  update public.lotes_entrada set captura_cerrada = true where id = p_lote_id;
  if not found then raise exception 'El lote de entrada no existe.'; end if;
end;
$$;

revoke all on function public.fn_cerrar_captura_lote(uuid) from public, anon;
grant execute on function public.fn_cerrar_captura_lote(uuid) to authenticated;

-- Lote cerrado: no se actualiza (canales, pesos, sucursal)
create or replace function public.fn_bloquear_lote_cerrado()
returns trigger
language plpgsql
as $$
begin
  if OLD.captura_cerrada then
    raise exception 'La captura de este lote está cerrada; no se puede modificar.';
  end if;
  return NEW;
end;
$$;

drop trigger if exists tr_bloquear_lote_cerrado on public.lotes_entrada;
create trigger tr_bloquear_lote_cerrado
  before update on public.lotes_entrada
  for each row execute function public.fn_bloquear_lote_cerrado();

-- Lote cerrado: no se registran despieces nuevos
create or replace function public.fn_bloquear_despiece_lote_cerrado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.lotes_entrada le where le.id = NEW.lote_id and le.captura_cerrada) then
    raise exception 'La captura de este lote está cerrada; no se pueden registrar despieces.';
  end if;
  return NEW;
end;
$$;

drop trigger if exists tr_bloquear_despiece_lote_cerrado on public.procesos_despiece;
create trigger tr_bloquear_despiece_lote_cerrado
  before insert on public.procesos_despiece
  for each row execute function public.fn_bloquear_despiece_lote_cerrado();

-- Ajustes y eliminaciones: se bloquean en la reversa común, que usan ambas funciones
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
  v_cerrada boolean;
  c record;
begin
  select * into v_proc from public.procesos_despiece where id = p_proceso_id for update;
  if not found then raise exception 'El proceso de despiece no existe.'; end if;
  if v_proc.estado <> 'finalizado' then raise exception 'Solo se ajustan o eliminan despiece finalizados.'; end if;

  select le.sucursal_id, le.captura_cerrada into v_sucursal, v_cerrada from public.lotes_entrada le where le.id = v_proc.lote_id;
  if v_cerrada then raise exception 'La captura de este lote está cerrada; no se puede ajustar ni eliminar.'; end if;

  select t.id into v_turno from public.turnos t
  where t.sucursal_id = v_sucursal and t.estado = 'abierto'
  order by t.fecha_apertura desc limit 1;
  if v_turno is null then raise exception 'No hay un turno abierto en la sucursal. Abre un turno antes de ajustar o eliminar.'; end if;

  select coalesce(sum(peso_obtenido), 0) into v_obtenido from public.despiece_lote where proceso_id = p_proceso_id;

  for c in select producto_id, peso_obtenido from public.despiece_lote where proceso_id = p_proceso_id loop
    update public.stock_sucursal set stock_actual = stock_actual - c.peso_obtenido
    where sucursal_id = v_sucursal and producto_id = c.producto_id;
    insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
    values (c.producto_id, v_sucursal, -c.peso_obtenido, 'ajuste', v_turno, p_proceso_id);
  end loop;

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
