-- Lectura de stock y kardex: administrador ve todas las sucursales; el resto solo la suya.
-- Sin estas políticas RLS deja vacías las consultas de la app (inventario).

create policy stock_sucursal_select on public.stock_sucursal
  for select to authenticated
  using (public.es_admin() or sucursal_id = public.mi_sucursal_activa());

create policy inventario_log_select on public.inventario_log
  for select to authenticated
  using (public.es_admin() or sucursal_id = public.mi_sucursal_activa());
