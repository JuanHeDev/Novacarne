-- El administrador no opera el PDV: solo el cajero de su sucursal abre turno.
-- Se reemplaza la política de insert de turnos (quitamos el "or es_admin()").
drop policy if exists turnos_insert on public.turnos;

create policy turnos_insert on public.turnos
  for insert to authenticated
  with check (
    usuario_id = auth.uid()
    and sucursal_id = public.mi_sucursal_cualquiera()
    and not public.es_admin()
  );
