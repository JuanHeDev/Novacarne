-- Registrar canales (lotes_entrada) y despiece (procesos_despiece / despiece_lote) es solo para cajeros
-- de su sucursal. El administrador ya no escribe en estas tablas.
create or replace function public.es_cajero()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.perfiles p
    where p.id = auth.uid() and p.rol = 'cajero' and p.deleted_at is null and p.activo
  );
$$;

revoke all on function public.es_cajero() from public, anon;
grant execute on function public.es_cajero() to authenticated;

drop policy if exists lotes_entrada_insert on public.lotes_entrada;
create policy lotes_entrada_insert on public.lotes_entrada
  for insert to authenticated
  with check (public.es_cajero() and sucursal_id = public.mi_sucursal_activa());

drop policy if exists procesos_despiece_insert on public.procesos_despiece;
create policy procesos_despiece_insert on public.procesos_despiece
  for insert to authenticated
  with check (public.es_cajero() and sucursal_id = public.mi_sucursal_activa());

drop policy if exists procesos_despiece_update on public.procesos_despiece;
create policy procesos_despiece_update on public.procesos_despiece
  for update to authenticated
  using (public.es_cajero() and sucursal_id = public.mi_sucursal_activa())
  with check (public.es_cajero() and sucursal_id = public.mi_sucursal_activa());

drop policy if exists despiece_lote_insert on public.despiece_lote;
create policy despiece_lote_insert on public.despiece_lote
  for insert to authenticated
  with check (
    public.es_cajero() and exists (
      select 1 from public.lotes_entrada le
      where le.id = lote_id and le.sucursal_id = public.mi_sucursal_activa()
    )
  );
