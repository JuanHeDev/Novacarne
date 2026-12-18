-- Cierre de turno desde el punto de venta: solo un cajero en un dispositivo autorizado.
-- Bloquea si quedan despieces en proceso o lotes con canal sin despiezar en la sucursal.
-- Calcula el corte de caja (cortes_caja) y cierra el turno en la misma transacción.
-- Sin política de update en turnos: la función security definer hace el cambio acotado.
create or replace function public.fn_cerrar_turno(p_saldo_real numeric, p_observaciones text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sucursal uuid := public.mi_sucursal_activa();
  v_turno public.turnos%rowtype;
  v_despieces int;
  v_lotes int;
  v_efectivo numeric;
  v_tarjeta numeric;
  v_vales numeric;
  v_egresos numeric;
  v_esperado numeric;
  v_corte uuid;
begin
  if not public.es_cajero() then raise exception 'Solo un cajero puede cerrar el turno.'; end if;
  if not public.fn_dispositivo_autorizado() then raise exception 'Este dispositivo no está autorizado para caja.'; end if;
  if p_saldo_real is null or p_saldo_real < 0 then raise exception 'Ingresa el efectivo contado en caja.'; end if;

  select * into v_turno from public.turnos
  where sucursal_id = v_sucursal and estado = 'abierto'
  order by fecha_apertura desc limit 1
  for update;
  if not found then raise exception 'No hay un turno abierto en tu sucursal.'; end if;

  select count(*) into v_despieces from public.procesos_despiece
  where sucursal_id = v_sucursal and estado = 'en_proceso';
  if v_despieces > 0 then
    raise exception 'Hay % despiece(s) en proceso. Finalízalos o elimínalos antes de cerrar el turno.', v_despieces;
  end if;

  -- Lote pendiente = kg de canal del lote mayores a los kg ya despiezados (mismo criterio que Entradas)
  select count(*) into v_lotes from public.lotes_entrada le
  where le.sucursal_id = v_sucursal
    and (select coalesce(sum((c->>'peso')::numeric), 0) from jsonb_array_elements(coalesce(le.pesos_canales, '[]'::jsonb)) c)
        > (select coalesce(sum(pd.peso_padre_kg), 0) from public.procesos_despiece pd where pd.lote_id = le.id and pd.estado = 'finalizado') + 0.001;
  if v_lotes > 0 then
    raise exception 'Hay % lote(s) con canal sin despiezar. Termina el despiece antes de cerrar el turno.', v_lotes;
  end if;

  select coalesce(sum(total) filter (where metodo_pago = 'efectivo'), 0),
         coalesce(sum(total) filter (where metodo_pago = 'tarjeta'), 0),
         coalesce(sum(total) filter (where metodo_pago = 'vale'), 0)
  into v_efectivo, v_tarjeta, v_vales
  from public.ventas where turno_id = v_turno.id;

  select coalesce(sum(monto_pagado) filter (where metodo_pago = 'efectivo'), 0) into v_egresos
  from public.pagos_proveedores where turno_id = v_turno.id;

  v_esperado := v_turno.fondo_fijo_inicial + v_efectivo - v_egresos;

  insert into public.cortes_caja (turno_id, sucursal_id, usuario_id, ventas_efectivo, ventas_tarjeta, ventas_vales, total_egresos, saldo_esperado, saldo_real, observaciones)
  values (v_turno.id, v_sucursal, auth.uid(), v_efectivo, v_tarjeta, v_vales, v_egresos, v_esperado, p_saldo_real, nullif(trim(coalesce(p_observaciones, '')), ''))
  returning id into v_corte;

  update public.turnos set estado = 'cerrado', fecha_cierre = now() where id = v_turno.id;

  return jsonb_build_object(
    'corte_id', v_corte,
    'fondo_fijo_inicial', v_turno.fondo_fijo_inicial,
    'ventas_efectivo', v_efectivo,
    'ventas_tarjeta', v_tarjeta,
    'ventas_vales', v_vales,
    'total_egresos', v_egresos,
    'saldo_esperado', v_esperado,
    'saldo_real', p_saldo_real,
    'diferencia', p_saldo_real - v_esperado
  );
end;
$$;

revoke all on function public.fn_cerrar_turno(numeric, text) from public, anon;
grant execute on function public.fn_cerrar_turno(numeric, text) to authenticated;
