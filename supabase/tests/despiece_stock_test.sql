-- Pruebas de canal -> despiece por periodos -> stock (transformación kg canal -> kg cortes).
-- Ejecutar SOLO en una base de prueba (local o branch). Todo corre en una transacción que se revierte.
-- Una aserción fallida lanza EXCEPTION con el nombre de la prueba.

begin;

-- Datos base
insert into public.sucursales (id, nombre, dirección, telefono, is_active)
values ('00000000-0000-0000-0000-00000000a001', 'Sucursal prueba', 'x', '0', true);

insert into public.productos (id, nombre, precio_venta)
values
  ('00000000-0000-0000-0000-00000000b000', 'CANAL', 0),
  ('00000000-0000-0000-0000-00000000b002', 'Pierna', 0),
  ('00000000-0000-0000-0000-00000000b003', 'Lomo', 0);

-- Stock inicial de canales: 10 pzas
insert into public.stock_sucursal (sucursal_id, producto_id, stock_actual)
values ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000b000', 10);

-- Los triggers de límite de canales y de peso preliminar no son objeto de esta prueba.
alter table public.lotes_entrada disable trigger tr_sincronizar_peso_canales;
alter table public.lotes_entrada disable trigger fn_validar_limite_canales;

insert into public.turnos (sucursal_id, estado, fondo_fijo_inicial)
values ('00000000-0000-0000-0000-00000000a001', 'abierto', 0);

-- Lote de 2 canales por 80 kg en total (peso_total_lote = 80). Entran 2 pzas (10 -> 12).
insert into public.lotes_entrada (id, cantidad_canales, sucursal_id, peso_bruto)
values ('00000000-0000-0000-0000-00000000c001', 2, '00000000-0000-0000-0000-00000000a001', 80);

do $$
declare v numeric;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b000';
  if v is distinct from 12 then raise exception 'FALLA 0: canal esperado 12 pzas, real %', v; end if;
  select peso_total_lote into v from public.lotes_entrada where id = '00000000-0000-0000-0000-00000000c001';
  if v is distinct from 80 then raise exception 'FALLA 0: peso del lote esperado 80 kg, real %', v; end if;
end $$;

-- 1) Periodo 1: consume 38 kg de canal (1 pza) y produce 38 kg de pierna. Sin merma.
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 1, 38, '00000000-0000-0000-0000-00000000a001', 'en_proceso');
-- 40 bruto - 2 tara = 38 kg
insert into public.despiece_lote (proceso_id, lote_id, producto_id, peso_bruto, peso_tara)
values ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b002', 40, 2);

update public.procesos_despiece set estado = 'finalizado', finalizado_at = now()
where id = '00000000-0000-0000-0000-00000000d001';

do $$
declare v numeric; n int;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 38 then raise exception 'FALLA 1: pierna esperada 38 kg, real %', v; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b000';
  if v is distinct from 11 then raise exception 'FALLA 1: canal esperado 11 pzas, real %', v; end if;
  select count(*) into n from public.inventario_log where referencia_id = '00000000-0000-0000-0000-00000000d001' and tipo_movimiento = 'despiece_salida' and cantidad = 1;
  if n <> 1 then raise exception 'FALLA 1: esperaba 1 despiece_salida de 1 pza, hay %', n; end if;
  select count(*) into n from public.inventario_log where referencia_id = '00000000-0000-0000-0000-00000000d001' and tipo_movimiento = 'merma' and cantidad <> 0;
  if n <> 0 then raise exception 'FALLA 1: no debía haber merma en el periodo 1'; end if;
end $$;

-- 2) Finalizar otra vez no duplica el stock
update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d001';

do $$
declare v numeric;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 38 then raise exception 'FALLA 2: duplicó stock, pierna = %', v; end if;
end $$;

-- 3) Cortes que superan los kg de canal restantes (quedan 42 kg; se intentan 50): falla y no cambia stock
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 1, 50, '00000000-0000-0000-0000-00000000a001', 'en_proceso');
insert into public.despiece_lote (proceso_id, lote_id, producto_id, peso_bruto, peso_tara)
values ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b003', 50, 0);

do $$
declare ok boolean := false; v numeric;
begin
  begin
    update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d002';
  exception when others then ok := true;
  end;
  if not ok then raise exception 'FALLA 3: debía fallar por kg de canal insuficientes'; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 38 then raise exception 'FALLA 3: pierna cambió a %', v; end if;
end $$;

-- 4) Periodo 2 válido (42 kg de canal) pero con turno cerrado: falla; con turno abierto: pasa
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 1, 42, '00000000-0000-0000-0000-00000000a001', 'en_proceso');
-- pierna 10 kg + lomo 30 kg = 40 kg de cortes; merma 2 kg al cerrar el lote
insert into public.despiece_lote (proceso_id, lote_id, producto_id, peso_bruto, peso_tara)
values
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b002', 10, 0),
  ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b003', 30, 0);

update public.turnos set estado = 'cerrado' where sucursal_id = '00000000-0000-0000-0000-00000000a001';

do $$
declare ok boolean := false;
begin
  begin
    update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d003';
  exception when others then ok := true;
  end;
  if not ok then raise exception 'FALLA 4: debía fallar sin turno abierto'; end if;
end $$;

update public.turnos set estado = 'abierto' where sucursal_id = '00000000-0000-0000-0000-00000000a001';
update public.procesos_despiece set estado = 'finalizado', finalizado_at = now()
where id = '00000000-0000-0000-0000-00000000d003';

do $$
declare v numeric; n int;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 48 then raise exception 'FALLA 4: pierna esperada 48 kg, real %', v; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b003';
  if v is distinct from 30 then raise exception 'FALLA 4: lomo esperado 30 kg, real %', v; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b000';
  if v is distinct from 10 then raise exception 'FALLA 4: canal esperado 10 pzas, real %', v; end if;
  select count(*) into n from public.inventario_log where referencia_id = '00000000-0000-0000-0000-00000000d003' and tipo_movimiento = 'merma' and cantidad = 2;
  if n <> 1 then raise exception 'FALLA 4: esperaba merma de 2 kg, hay %', n; end if;
end $$;

-- 5) Ningún stock puede quedar negativo (restricción de tabla)
do $$
declare ok boolean := false;
begin
  begin
    update public.stock_sucursal set stock_actual = -1
    where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  exception when check_violation then ok := true;
  end;
  if not ok then raise exception 'FALLA 5: se permitió stock negativo'; end if;
end $$;

-- 6) stock_general = suma de stock_sucursal
do $$
declare diferencias int;
begin
  select count(*) into diferencias
  from public.stock_general g
  join (select producto_id, sum(stock_actual) as total from public.stock_sucursal group by producto_id) s using (producto_id)
  where g.stock_actual is distinct from s.total;
  if diferencias <> 0 then raise exception 'FALLA 6: stock_general no coincide en % productos', diferencias; end if;
end $$;

rollback;
