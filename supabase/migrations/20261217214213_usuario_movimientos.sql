-- Quién hizo cada movimiento: se guarda el nombre al momento del registro
-- (así el historial de un cajero muestra el autor aunque no pueda leer perfiles ajenos).

create or replace function public.fn_nombre_usuario_actual()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select nombre_completo from public.perfiles where id = auth.uid()
$$;

revoke all on function public.fn_nombre_usuario_actual() from public, anon;
grant execute on function public.fn_nombre_usuario_actual() to authenticated;

alter table public.inventario_log add column if not exists usuario_nombre text default public.fn_nombre_usuario_actual();
alter table public.procesos_despiece add column if not exists usuario_nombre text default public.fn_nombre_usuario_actual();
alter table public.ajustes_despiece add column if not exists usuario_nombre text default public.fn_nombre_usuario_actual();
