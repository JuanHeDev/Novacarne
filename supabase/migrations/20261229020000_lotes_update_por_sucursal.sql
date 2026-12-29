-- Actualizar un lote: solo el cajero de su sucursal, igual que al registrarlo.
-- El administrador edita canales y cierra la captura con funciones security definer.
drop policy if exists lotes_entrada_update on public.lotes_entrada;
create policy lotes_entrada_update on public.lotes_entrada
  for update to authenticated
  using (public.es_cajero() and sucursal_id = public.mi_sucursal_activa())
  with check (public.es_cajero() and sucursal_id = public.mi_sucursal_activa());
