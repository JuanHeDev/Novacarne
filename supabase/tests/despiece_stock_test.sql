-- Pruebas de canal -> despiece -> stock. Ejecutar SOLO en una base de prueba (local o branch).
-- Todo corre en una transacción que se revierte al final.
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
-- El de entrada de canales (tr_entrada_canales_lote) sí debe correr.
alter table public.lotes_entrada disable trigger tr_sincronizar_peso_canales;
alter table public.lotes_entrada disable trigger fn_validar_limite_canales;

insert into public.turnos (sucursal_id, estado, fondo_fijo_inicial)
values ('00000000-0000-0000-0000-00000000a001', 'abierto', 0);

-- Lote de 2 canales: entran 2 pzas al stock de CANAL (10 -> 12)
insert into public.lotes_entrada (id, cantidad_canales, sucursal_id)
values ('00000000-0000-0000-0000-00000000c001', 2, '00000000-0000-0000-0000-00000000a001');

do $$
declare v numeric;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b000';
  if v is distinct from 12 then raise exception 'FALLA 0: canal esperado 12 pzas, real %', v; end if;
end $$;

-- Proceso: 2 canales (pzas) que pesan 80 kg
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 2, 80, '00000000-0000-0000-0000-00000000a001', 'en_proceso');

-- Cortes: 50 bruto - 2 tara = 48 kg ; 30 bruto - 0 tara = 30 kg => obtenido 78, merma 2 kg
insert into public.despiece_lote (lote_id, producto_id, peso_bruto, peso_tara)
values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b002', 50, 2),
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000b003', 30, 0);

-- 1) Finalizar: cortes suben (kg), canal baja (pzas), kardex completo
update public.procesos_despiece set estado = 'finalizado', finalizado_at = now()
where id = '00000000-0000-0000-0000-00000000d001';

do $$
declare v numeric; n int;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 48 then raise exception 'FALLA 1: pierna esperada 48 kg, real %', v; end if;

  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b000';
  if v is distinct from 10 then raise exception 'FALLA 1: canal esperado 10 pzas, real %', v; end if;

  select count(*) into n from public.inventario_log where referencia_id = '00000000-0000-0000-0000-00000000d001' and tipo_movimiento = 'despiece_entrada';
  if n <> 2 then raise exception 'FALLA 1: esperaba 2 despiece_entrada, hay %', n; end if;
  select count(*) into n from public.inventario_log where referencia_id = '00000000-0000-0000-0000-00000000d001' and tipo_movimiento = 'despiece_salida' and cantidad = 2;
  if n <> 1 then raise exception 'FALLA 1: esperaba 1 despiece_salida de 2 pzas, hay %', n; end if;
  select count(*) into n from public.inventario_log where referencia_id = '00000000-0000-0000-0000-00000000d001' and tipo_movimiento = 'merma' and cantidad = 2;
  if n <> 1 then raise exception 'FALLA 1: esperaba merma de 2 kg, hay %', n; end if;
end $$;

-- 2) Finalizar otra vez no duplica el stock
update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d001';

do $$
declare v numeric;
begin
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 48 then raise exception 'FALLA 2: duplicó stock, pierna = %', v; end if;
end $$;

-- 3) Merma negativa (cortes de 78 kg con canal de 70 kg): falla y no cambia stock
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d002', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 2, 70, '00000000-0000-0000-0000-00000000a001', 'en_proceso');

do $$
declare ok boolean := false; v numeric;
begin
  begin
    update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d002';
  exception when others then ok := true;
  end;
  if not ok then raise exception 'FALLA 3: debía fallar con merma negativa'; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 48 then raise exception 'FALLA 3: stock cambió a %', v; end if;
end $$;

-- 4) Canales insuficientes (pide 50, hay 10): falla y no cambia stock
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d004', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 50, 80, '00000000-0000-0000-0000-00000000a001', 'en_proceso');

do $$
declare ok boolean := false; v numeric;
begin
  begin
    update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d004';
  exception when others then ok := true;
  end;
  if not ok then raise exception 'FALLA 4: debía fallar por canales insuficientes'; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b000';
  if v is distinct from 10 then raise exception 'FALLA 4: canal cambió a %', v; end if;
end $$;

-- 5) Sin turno abierto: falla y no cambia stock
update public.turnos set estado = 'cerrado' where sucursal_id = '00000000-0000-0000-0000-00000000a001';
insert into public.procesos_despiece (id, lote_id, producto_padre_id, cantidad_padre_usada, peso_padre_kg, sucursal_id, estado)
values ('00000000-0000-0000-0000-00000000d003', '00000000-0000-0000-0000-00000000c001',
        '00000000-0000-0000-0000-00000000b000', 2, 80, '00000000-0000-0000-0000-00000000a001', 'en_proceso');

do $$
declare ok boolean := false; v numeric;
begin
  begin
    update public.procesos_despiece set estado = 'finalizado' where id = '00000000-0000-0000-0000-00000000d003';
  exception when others then ok := true;
  end;
  if not ok then raise exception 'FALLA 5: debía fallar sin turno abierto'; end if;
  select stock_actual into v from public.stock_sucursal
  where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  if v is distinct from 48 then raise exception 'FALLA 5: stock cambió a %', v; end if;
end $$;

-- 6) Ningún stock puede quedar negativo (restricción de tabla)
do $$
declare ok boolean := false;
begin
  begin
    update public.stock_sucursal set stock_actual = -1
    where sucursal_id = '00000000-0000-0000-0000-00000000a001' and producto_id = '00000000-0000-0000-0000-00000000b002';
  exception when check_violation then ok := true;
  end;
  if not ok then raise exception 'FALLA 6: se permitió stock negativo'; end if;
end $$;

-- 7) stock_general = suma de stock_sucursal
do $$
declare diferencias int;
begin
  select count(*) into diferencias
  from public.stock_general g
  join (select producto_id, sum(stock_actual) as total from public.stock_sucursal group by producto_id) s using (producto_id)
  where g.stock_actual is distinct from s.total;
  if diferencias <> 0 then raise exception 'FALLA 7: stock_general no coincide en % productos', diferencias; end if;
end $$;

rollback;
