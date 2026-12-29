-- Guardado de un despiece en una sola transacción, idempotente por p_id (reintentos de la cola sin conexión).
-- security invoker: aplican las políticas RLS de procesos_despiece y despiece_lote.
create or replace function public.fn_registrar_despiece(
  p_id uuid, p_usuario_id uuid, p_lote_id uuid, p_consumo_kg numeric,
  p_piezas numeric, p_cortes jsonb, p_finalizado_at timestamptz
) returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_usuario_id is distinct from auth.uid() then
    raise exception 'Este despiece lo capturó otro usuario.';
  end if;
  -- Un reintento que llega mientras el primer envío sigue en curso espera a que termine
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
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
