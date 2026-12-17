-- Bitácora de cambios de canales de un lote: quién cambió qué (cantidad o pesos).

create table if not exists public.lotes_entrada_cambios (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes_entrada(id),
  usuario_nombre text default public.fn_nombre_usuario_actual(),
  antes jsonb not null,
  despues jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.lotes_entrada_cambios enable row level security;

create policy lotes_entrada_cambios_select on public.lotes_entrada_cambios
  for select to authenticated using (true);

create or replace function public.fn_editar_canales_lote(p_lote_id uuid, p_pesos jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_canal uuid := public.fn_producto_canal_id();
  v_sucursal uuid;
  v_cerrada boolean;
  v_tara numeric;
  v_anterior integer;
  v_pesos_antes jsonb;
  v_nuevo integer;
  v_kg_nuevo numeric;
  v_kg_usados numeric;
  v_stock numeric;
  v_turno uuid;
  v_delta integer;
begin
  select le.sucursal_id, le.captura_cerrada, le.cantidad_canales, coalesce(le.peso_tara, 0), le.pesos_canales
    into v_sucursal, v_cerrada, v_anterior, v_tara, v_pesos_antes
  from public.lotes_entrada le where le.id = p_lote_id for update;
  if not found then raise exception 'El lote de entrada no existe.'; end if;

  if not (public.es_admin() or (public.es_cajero() and v_sucursal = public.mi_sucursal_activa())) then
    raise exception 'No tienes permiso para modificar los canales de este lote.';
  end if;
  if v_cerrada then raise exception 'La captura de este lote está cerrada; no se puede modificar.'; end if;

  if jsonb_typeof(p_pesos) <> 'array' or jsonb_array_length(p_pesos) = 0 then
    raise exception 'El lote debe tener al menos un canal.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_pesos) x where (x->>'peso')::numeric <= 0) then
    raise exception 'Todos los canales deben tener peso mayor a cero.';
  end if;

  v_nuevo := jsonb_array_length(p_pesos);
  select coalesce(sum((x->>'peso')::numeric), 0) into v_kg_nuevo from jsonb_array_elements(p_pesos) x;

  select coalesce(sum(peso_padre_kg), 0) into v_kg_usados
  from public.procesos_despiece where lote_id = p_lote_id and estado = 'finalizado';
  if v_kg_usados > v_kg_nuevo + 0.001 then
    raise exception 'Los periodos de despiece ya capturados suman % kg; el nuevo peso del lote (% kg) no puede ser menor.', v_kg_usados, v_kg_nuevo;
  end if;

  v_delta := v_nuevo - v_anterior;
  if v_delta <> 0 then
    select t.id into v_turno from public.turnos t
    where t.sucursal_id = v_sucursal and t.estado = 'abierto'
    order by t.fecha_apertura desc limit 1;

    insert into public.stock_sucursal (sucursal_id, producto_id, stock_actual)
    values (v_sucursal, v_canal, v_delta)
    on conflict (sucursal_id, producto_id)
    do update set stock_actual = public.stock_sucursal.stock_actual + excluded.stock_actual;

    select stock_actual into v_stock from public.stock_sucursal
    where sucursal_id = v_sucursal and producto_id = v_canal;
    if v_stock < 0 then
      raise exception 'Quitar canales deja el stock de canal en negativo (% canales). Ya se usaron en despieces.', v_stock;
    end if;

    insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
    values (v_canal, v_sucursal, v_delta, 'ajuste', v_turno, p_lote_id);
  end if;

  if v_pesos_antes is distinct from p_pesos then
    insert into public.lotes_entrada_cambios (lote_id, antes, despues)
    values (p_lote_id, coalesce(v_pesos_antes, '[]'::jsonb), p_pesos);
  end if;

  update public.lotes_entrada
  set pesos_canales = p_pesos,
      cantidad_canales = v_nuevo,
      peso_bruto = v_kg_nuevo + v_tara
  where id = p_lote_id;
end;
$$;

revoke all on function public.fn_editar_canales_lote(uuid, jsonb) from public, anon;
grant execute on function public.fn_editar_canales_lote(uuid, jsonb) to authenticated;
