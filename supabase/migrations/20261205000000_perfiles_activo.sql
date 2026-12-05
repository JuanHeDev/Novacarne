-- Estado habilitado/deshabilitado de cada usuario.
-- La cuenta en Auth se banea desde la Edge Function cambiar-estado-usuario;
-- esta columna sirve a la UI y hace que un admin deshabilitado pierda sus permisos RLS.

alter table public.perfiles
  add column if not exists activo boolean not null default true;

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.perfiles
    where id = auth.uid()
      and rol = 'administrador'
      and deleted_at is null
      and activo
  );
$$;
