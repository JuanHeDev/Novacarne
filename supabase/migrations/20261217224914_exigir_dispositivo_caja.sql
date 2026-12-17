-- Caja (abrir turno y registrar ventas) solo desde dispositivos autorizados.
-- ANTES DE APLICAR: el administrador debe registrar los dispositivos de cajeros (consultas > Dispositivos).

drop policy if exists turnos_insert on public.turnos;
create policy turnos_insert on public.turnos
  for insert to authenticated
  with check (
    usuario_id = auth.uid()
    and sucursal_id = public.mi_sucursal_cualquiera()
    and not public.es_admin()
    and public.fn_dispositivo_autorizado()
  );

create or replace function public.fn_registrar_venta(p_items jsonb, p_metodo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sucursal uuid := public.mi_sucursal_activa();
  v_turno uuid;
  v_venta uuid;
  v_total numeric := 0;
  it jsonb;
  v_prod uuid;
  v_cant numeric;
  v_precio numeric;
  v_nombre text;
  v_stock numeric;
begin
  if not public.es_cajero() then raise exception 'Solo un cajero puede registrar ventas.'; end if;
  if not public.fn_dispositivo_autorizado() then raise exception 'Este dispositivo no está autorizado para caja.'; end if;
  if p_metodo not in ('efectivo', 'tarjeta', 'transferencia') then raise exception 'Método de pago no válido.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'La venta no tiene productos.'; end if;

  select t.id into v_turno from public.turnos t
  where t.sucursal_id = v_sucursal and t.estado = 'abierto'
  order by t.fecha_apertura desc limit 1;
  if v_turno is null then raise exception 'No hay un turno abierto en tu sucursal.'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    v_cant := (it->>'cantidad')::numeric;
    if v_cant is null or v_cant <= 0 then raise exception 'Cada producto debe tener cantidad mayor a cero.'; end if;
    select p.precio_venta into v_precio from public.productos p
    where p.id = (it->>'producto_id')::uuid and p.deleted_at is null and not coalesce(p.es_insumo, false);
    if not found then raise exception 'Producto no disponible para venta.'; end if;
    v_total := v_total + round(v_precio * v_cant, 2);
  end loop;

  insert into public.ventas (sucursal_id, vendedor_id, total, metodo_pago, turno_id)
  values (v_sucursal, auth.uid(), v_total, p_metodo, v_turno)
  returning id into v_venta;

  for it in select * from jsonb_array_elements(p_items) loop
    v_prod := (it->>'producto_id')::uuid;
    v_cant := (it->>'cantidad')::numeric;
    select p.precio_venta, p.nombre into v_precio, v_nombre from public.productos p where p.id = v_prod;

    update public.stock_sucursal set stock_actual = stock_actual - v_cant
    where sucursal_id = v_sucursal and producto_id = v_prod
    returning stock_actual into v_stock;
    if not found or v_stock < 0 then
      raise exception 'Stock insuficiente de %.', v_nombre;
    end if;

    insert into public.venta_detalles (venta_id, producto_id, cantidad, precio_unitario)
    values (v_venta, v_prod, v_cant, v_precio);

    insert into public.inventario_log (producto_id, sucursal_id, cantidad, tipo_movimiento, turno_id, referencia_id)
    values (v_prod, v_sucursal, -v_cant, 'venta', v_turno, v_venta);
  end loop;

  return v_venta;
end;
$$;

revoke all on function public.fn_registrar_venta(jsonb, text) from public, anon;
grant execute on function public.fn_registrar_venta(jsonb, text) to authenticated;
