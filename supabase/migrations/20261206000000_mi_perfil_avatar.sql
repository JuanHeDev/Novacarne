-- Edición del propio perfil (nombre y foto) sin poder cambiar rol, sucursal ni estado.

alter table public.perfiles
  add column if not exists avatar_url text;

-- Solo toca nombre y foto del usuario autenticado; rol, sucursal y activo quedan fuera.
create or replace function public.actualizar_mi_perfil(p_nombre text, p_avatar_url text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.perfiles
  set nombre_completo = p_nombre,
      avatar_url = coalesce(p_avatar_url, avatar_url)
  where id = auth.uid()
    and deleted_at is null;
$$;

revoke all on function public.actualizar_mi_perfil(text, text) from public, anon;
grant execute on function public.actualizar_mi_perfil(text, text) to authenticated;

-- Bucket público de lectura; cada usuario solo escribe dentro de su carpeta {uid}/.
insert into storage.buckets (id, name, public)
values ('avatares', 'avatares', true)
on conflict (id) do nothing;

-- SELECT también es necesario: upsert lee la fila existente antes de actualizarla.
create policy avatares_select_propio on storage.objects
  for select to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatares_insert_propio on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatares_update_propio on storage.objects
  for update to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);

create policy avatares_delete_propio on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatares' and (storage.foldername(name))[1] = auth.uid()::text);
