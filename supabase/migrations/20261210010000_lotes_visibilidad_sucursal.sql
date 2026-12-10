-- Cada sucursal ve solo los lotes que capturó; el administrador ve todos.
drop policy if exists lotes_entrada_select on public.lotes_entrada;

create policy lotes_entrada_select on public.lotes_entrada
  for select to authenticated
  using (public.es_admin() or sucursal_id = public.mi_sucursal_cualquiera());
