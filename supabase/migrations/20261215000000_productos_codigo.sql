-- Código corto de producto (3 dígitos, 001-999) visible en la app y en los Excel.
-- Los productos existentes reciben código por orden de alta; los nuevos lo toman
-- automáticamente del trigger. El código no se reutiliza aunque el producto se elimine.

alter table public.productos add column if not exists codigo text;

-- 1) Backfill: 001, 002, ... según created_at (falla si hay más de 999 productos)
with orden as (
  select id, row_number() over (order by created_at, id) as n
  from public.productos
)
update public.productos p
set codigo = lpad(o.n::text, 3, '0')
from orden o
where o.id = p.id;

-- 2) Restricciones
alter table public.productos alter column codigo set not null;
alter table public.productos drop constraint if exists productos_codigo_formato;
alter table public.productos add constraint productos_codigo_formato check (codigo ~ '^[0-9]{3}$');
alter table public.productos drop constraint if exists productos_codigo_key;
alter table public.productos add constraint productos_codigo_key unique (codigo);

-- 3) Asignación automática en alta: siguiente número libre
create or replace function public.fn_productos_asignar_codigo()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.codigo is null then
    select lpad((coalesce(max(codigo::int), 0) + 1)::text, 3, '0')
      into new.codigo
    from public.productos;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_productos_asignar_codigo on public.productos;
create trigger trg_productos_asignar_codigo
  before insert on public.productos
  for each row execute function public.fn_productos_asignar_codigo();
