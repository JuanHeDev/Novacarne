-- Despiece: el canal (pzas) entra al stock al registrar el lote de entrada;
-- al finalizar el despiece se descuenta el canal (pzas) y los cortes (kg) suben el stock.
-- El stock nunca queda negativo.

-- 0) Helpers
-- Producto canal: todos los cortes derivan de él. Falla si no existe.
create or replace function public.fn_producto_canal_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.productos
  where nombre = 'CANAL' and deleted_at is null
  limit 1;
$$;

-- Sucursal del usuario activo (cualquier rol). Para abrir turnos.
create or replace function public.mi_sucursal_cualquiera()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.sucursal_id
  from public.perfiles p
  where p.id = auth.uid() and p.deleted_at is null and p.activo;
$$;

revoke all on function public.mi_sucursal_cualquiera() from public, anon;
grant execute on function public.mi_sucursal_cualquiera() to authenticated;

-- 1a) Rendimiento de fórmulas y reglas básicas
alter table public.formulas_despiece
  add column if not exists porcentaje_rendimiento numeric,
  add constraint formulas_despiece_rendimiento_check
    check (porcentaje_rendimiento is null or (porcentaje_rendimiento >= 0 and porcentaje_rendimiento <= 100)),
  add constraint formulas_despiece_padre_distinto_hijo
    check (producto_padre_id <> producto_hijo_id);

-- 1b) Proceso ligado al lote, con estado y peso del canal en kg (la merma se mide en kg)
alter table public.procesos_despiece
  add column if not exists lote_id uuid references public.lotes_entrada(id),
  add column if not exists estado text not null default 'en_proceso',
  add column if not exists finalizado_at timestamptz,
  add column if not exists peso_padre_kg numeric(12,3),
  add constraint procesos_despiece_estado_check check (estado in ('en_proceso', 'finalizado'));

-- 1c) Movimiento nuevo para la entrada de canales al lote
alter table public.inventario_log drop constraint if exists inventario_log_tipo_movimiento_check;
alter table public.inventario_log
  add constraint inventario_log_tipo_movimiento_check
  check (tipo_movimiento in ('compra', 'venta', 'despiece_entrada', 'despiece_salida', 'merma', 'ajuste', 'entrada_canal'));

-- 1d) Ningún stock por sucursal puede ser negativo (NOT VALID: no revisa filas existentes)
alter table public.stock_sucursal
  add constraint stock_sucursal_no_negativo check (stock_actual >= 0) not valid;

-- 1e) Se retira el trigger anterior que usaba productos.stock_actual
drop trigger if exists tr_stock_despiece on public.despiece_lote;
drop function if exists public.fn_actualizar_stock_despiece();

-- 1f) Al registrar el lote: entran los canales (pzas) al stock de CANAL en la sucursal
create or replace function public.fn_entrada_canales_lote()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_canal uuid := public.fn_producto_canal_id();
  v_turno uuid;
begin
  if v_canal is null then
    raise exception 'No existe el producto CANAL en el catálogo.';
  end if;
  if NEW.sucursal_id is null then
    raise exception 'El lote de entrada debe tener sucursal.';
  end if;

  select t.id into v_turno from public.turnos t
  where t.sucursal_id = NEW.sucursal_id and t.estado = 'abierto'
  order by t.fecha_apertura desc limit 1;

  insert into public.stock_sucursal (sucursal_id, producto_id, stock_actual)
  values (NEW.sucursal_id, v_canal, NEW.cantidad_canales)
  on conflict (sucursal_id, producto_id)
  do update set stock_actual = public.stock_sucursal.stock_actual + excluded.stock_actual;

  insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
  values (v_canal, NEW.sucursal_id, NEW.cantidad_canales, 'entrada_canal', v_turno, NEW.id);

  return NEW;
end;
$$;

drop trigger if exists tr_entrada_canales_lote on public.lotes_entrada;
create trigger tr_entrada_canales_lote
  after insert on public.lotes_entrada
  for each row execute function public.fn_entrada_canales_lote();

-- 1g) Al pasar a 'finalizado': mueve el stock y registra el kardex, en una transacción.
-- SECURITY DEFINER: el tablajero no tiene escritura directa sobre stock_sucursal.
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
  r record;
begin
  if NEW.producto_padre_id is distinct from v_canal then
    raise exception 'El producto padre de un despiece debe ser el CANAL.';
  end if;

  select le.sucursal_id into v_sucursal from public.lotes_entrada le where le.id = NEW.lote_id;
  if v_sucursal is null then
    raise exception 'El lote de entrada no existe o no tiene sucursal asignada.';
  end if;

  select t.id into v_turno from public.turnos t
  where t.sucursal_id = v_sucursal and t.estado = 'abierto'
  order by t.fecha_apertura desc limit 1;
  if v_turno is null then
    raise exception 'No hay un turno abierto en la sucursal. Abre un turno antes de finalizar el despiece.';
  end if;

  select count(*), coalesce(sum(peso_obtenido), 0) into v_cortes, v_obtenido
  from public.despiece_lote where lote_id = NEW.lote_id;
  if v_cortes = 0 then
    raise exception 'El lote no tiene cortes registrados en el despiece.';
  end if;

  -- Merma en kg = peso del canal - peso de los cortes. Negativa = error de captura.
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
  for r in select producto_id, peso_obtenido from public.despiece_lote where lote_id = NEW.lote_id loop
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

drop trigger if exists tr_finalizar_despiece on public.procesos_despiece;
create trigger tr_finalizar_despiece
  after update of estado on public.procesos_despiece
  for each row
  when (NEW.estado = 'finalizado' and OLD.estado is distinct from 'finalizado')
  execute function public.fn_finalizar_despiece();

-- 1h) Stock total por producto (suma de sucursales). Sin security_invoker: muestra el total aunque RLS filtre por sucursal.
create or replace view public.stock_general as
select producto_id, sum(stock_actual) as stock_actual
from public.stock_sucursal
group by producto_id;

grant select on public.stock_general to authenticated;

-- 1i) Turnos: una sola apertura por sucursal y permisos por sucursal
create unique index if not exists turnos_una_abierta_por_sucursal
  on public.turnos (sucursal_id) where estado = 'abierto';

create policy turnos_select on public.turnos
  for select to authenticated
  using (sucursal_id = public.mi_sucursal_cualquiera() or public.es_admin());

create policy turnos_insert on public.turnos
  for insert to authenticated
  with check (
    usuario_id = auth.uid()
    and (sucursal_id = public.mi_sucursal_cualquiera() or public.es_admin())
  );

-- 1j) RLS del despiece: cualquier usuario activo escribe solo en su sucursal; el admin en todas.
-- (Producción tiene roles cajero y administrador; no existe 'tablajero'.)
create or replace function public.mi_sucursal_activa()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select p.sucursal_id
  from public.perfiles p
  where p.id = auth.uid() and p.deleted_at is null and p.activo;
$$;

revoke all on function public.mi_sucursal_activa() from public, anon;
grant execute on function public.mi_sucursal_activa() to authenticated;

alter table public.procesos_despiece enable row level security;
alter table public.despiece_lote enable row level security;

create policy procesos_despiece_select on public.procesos_despiece
  for select to authenticated using (true);

create policy procesos_despiece_insert on public.procesos_despiece
  for insert to authenticated
  with check (sucursal_id = public.mi_sucursal_activa() or public.es_admin());

create policy procesos_despiece_update on public.procesos_despiece
  for update to authenticated
  using (sucursal_id = public.mi_sucursal_activa() or public.es_admin())
  with check (sucursal_id = public.mi_sucursal_activa() or public.es_admin());

create policy despiece_lote_select on public.despiece_lote
  for select to authenticated using (true);

create policy despiece_lote_insert on public.despiece_lote
  for insert to authenticated
  with check (exists (
    select 1 from public.lotes_entrada le
    where le.id = lote_id and (le.sucursal_id = public.mi_sucursal_activa() or public.es_admin())
  ));
