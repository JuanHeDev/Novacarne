-- Registro de dispositivos autorizados para caja. Cada petición trae el header x-dispositivo-id.
-- Esta migración solo crea el registro y la función; la exigencia se activa en 20261217231100.

create table if not exists public.dispositivos_autorizados (
  id uuid primary key default gen_random_uuid(),
  dispositivo_id text not null unique,
  nombre text not null,
  sucursal_id uuid references public.sucursales(id),  -- null = cualquier sucursal
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.dispositivos_autorizados enable row level security;

create policy dispositivos_autorizados_select on public.dispositivos_autorizados
  for select to authenticated using (public.es_admin());
create policy dispositivos_autorizados_insert on public.dispositivos_autorizados
  for insert to authenticated with check (public.es_admin());
create policy dispositivos_autorizados_update on public.dispositivos_autorizados
  for update to authenticated using (public.es_admin()) with check (public.es_admin());

-- Verdadero si el administrador hace la petición, o si el dispositivo está activo y es de la sucursal del usuario (o de cualquiera).
create or replace function public.fn_dispositivo_autorizado()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id text;
begin
  if public.es_admin() then return true; end if;
  v_id := (coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb) ->> 'x-dispositivo-id';
  if v_id is null then return false; end if;
  return exists (
    select 1 from public.dispositivos_autorizados d
    where d.dispositivo_id = v_id
      and d.activo
      and (d.sucursal_id is null or d.sucursal_id = public.mi_sucursal_activa())
  );
end;
$$;

revoke all on function public.fn_dispositivo_autorizado() from public, anon;
grant execute on function public.fn_dispositivo_autorizado() to authenticated;
