-- Despiece por periodos: un lote de canales puede despiezarse en varios procesos.
-- Cada proceso consume kg de canal (= kg de sus cortes) del pool del lote; las piezas de canal se descuentan proporcionalmente.

alter table public.despiece_lote
  add column if not exists proceso_id uuid references public.procesos_despiece(id);

create or replace function public.fn_finalizar_despiece()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_canal uuid := public.fn_producto_canal_id();
  v_sucursal uuid;
  v_turno uuid;
  v_cortes int;
  v_obtenido numeric := 0;
  v_merma numeric;
  v_stock_canal numeric;
  v_total_kg numeric;
  v_usados_kg numeric;
  r record;
begin
  if NEW.producto_padre_id is distinct from v_canal then
    raise exception 'El producto padre de un despiece debe ser el CANAL.';
  end if;

  select le.sucursal_id, le.peso_total_lote into v_sucursal, v_total_kg
  from public.lotes_entrada le where le.id = NEW.lote_id;
  if v_sucursal is null then
    raise exception 'El lote de entrada no existe o no tiene sucursal asignada.';
  end if;

  -- Los kg de cortes de todos los periodos no pueden superar los kg de canal del lote
  select coalesce(sum(peso_padre_kg), 0) into v_usados_kg
  from public.procesos_despiece
  where lote_id = NEW.lote_id and estado = 'finalizado' and id <> NEW.id;
  if v_usados_kg + NEW.peso_padre_kg > v_total_kg + 0.001 then
    raise exception 'Los cortes (% kg) superan los kg de canal disponibles (% kg).', NEW.peso_padre_kg, round(v_total_kg - v_usados_kg, 3);
  end if;

  select t.id into v_turno from public.turnos t
  where t.sucursal_id = v_sucursal and t.estado = 'abierto'
  order by t.fecha_apertura desc limit 1;
  if v_turno is null then
    raise exception 'No hay un turno abierto en la sucursal. Abre un turno antes de finalizar el despiece.';
  end if;

  select count(*), coalesce(sum(peso_obtenido), 0) into v_cortes, v_obtenido
  from public.despiece_lote where proceso_id = NEW.id;
  if v_cortes = 0 then
    raise exception 'El proceso no tiene cortes registrados en el despiece.';
  end if;

  -- Canal consumido = kg de cortes (transformación kg a kg). Merma = canal no convertido; negativa = error.
  if NEW.peso_padre_kg is null then
    raise exception 'Falta el peso del canal en kg para calcular la merma.';
  end if;
  v_merma := round(NEW.peso_padre_kg - v_obtenido, 3);
  if v_merma < 0 then
    raise exception 'El peso de los cortes (% kg) supera el peso del canal (% kg).', v_obtenido, NEW.peso_padre_kg;
  end if;

  -- Stock de canales (pzas) suficiente: nunca negativo
  select coalesce(stock_actual, 0) into v_stock_canal from public.stock_sucursal
  where sucursal_id = v_sucursal and producto_id = v_canal;
  if v_stock_canal < NEW.cantidad_padre_usada then
    raise exception 'Stock de canales insuficiente: hay % pzas y se intentan descontar %.', v_stock_canal, NEW.cantidad_padre_usada;
  end if;

  -- Entrada de cada corte (kg)
  for r in select producto_id, peso_obtenido from public.despiece_lote where proceso_id = NEW.id loop
    insert into public.stock_sucursal (sucursal_id, producto_id, stock_actual)
    values (v_sucursal, r.producto_id, r.peso_obtenido)
    on conflict (sucursal_id, producto_id)
    do update set stock_actual = public.stock_sucursal.stock_actual + excluded.stock_actual;

    insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
    values (r.producto_id, v_sucursal, r.peso_obtenido, 'despiece_entrada', v_turno, NEW.id);
  end loop;

  -- Salida de canales (pzas)
  update public.stock_sucursal set stock_actual = stock_actual - NEW.cantidad_padre_usada
  where sucursal_id = v_sucursal and producto_id = v_canal;

  insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
  values (v_canal, v_sucursal, NEW.cantidad_padre_usada, 'despiece_salida', v_turno, NEW.id);

  -- Merma (kg): solo kardex, no toca stock
  insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
  values (v_canal, v_sucursal, v_merma, 'merma', v_turno, NEW.id);

  return NEW;
end;
$$;
