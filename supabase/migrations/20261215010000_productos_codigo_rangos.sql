-- Rangos de código por categoría:
--   bimbo 001-050 · embutidos 051-100 · carnes 101-200 · subcerdo 201-299 · lacteos 300-399
--   cualquier otra categoría (p. ej. empaque, otros) comparte 400-999.
-- Al crear un producto, o cambiarle la categoría, el código se asigna dentro de su rango.
-- Los productos existentes se renumeran dentro de su rango, por orden de alta.

-- 1) Rango de una categoría: {inicio, fin}
create or replace function public.fn_rango_codigo(p_categoria text)
returns int[]
language sql
immutable
as $$
  select case lower(trim(coalesce(p_categoria, '')))
    when 'bimbo'     then array[1, 50]
    when 'embutidos' then array[51, 100]
    when 'carnes'    then array[101, 200]
    when 'subcerdo'  then array[201, 299]
    when 'lacteos'   then array[300, 399]
    else array[400, 999]
  end;
$$;

-- 2) Renumeración de los existentes (quita restricciones para evitar choques entre filas)
do $$
begin
  if exists (
    select 1
    from (
      select (public.fn_rango_codigo(categoria))[1] as ini,
             (public.fn_rango_codigo(categoria))[2] as fin,
             count(*) as total
      from public.productos
      group by 1, 2
    ) g
    where g.total > g.fin - g.ini + 1
  ) then
    raise exception 'Una categoría tiene más productos que códigos en su rango';
  end if;
end $$;

alter table public.productos drop constraint if exists productos_codigo_key;
alter table public.productos drop constraint if exists productos_codigo_formato;

with calc as (
  select p.id,
         (public.fn_rango_codigo(p.categoria))[1] as ini,
         row_number() over (
           partition by (public.fn_rango_codigo(p.categoria))[1]
           order by p.created_at, p.id
         ) as n
  from public.productos p
)
update public.productos p
set codigo = lpad((c.ini + c.n - 1)::text, 3, '0')
from calc c
where c.id = p.id;

alter table public.productos add constraint productos_codigo_formato check (codigo ~ '^[0-9]{3}$');
alter table public.productos add constraint productos_codigo_key unique (codigo);

-- 3) Trigger: asigna el primer código libre del rango al crear, y al cambiar de categoría
-- si el código actual queda fuera del nuevo rango.
create or replace function public.fn_productos_asignar_codigo()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  r int[] := public.fn_rango_codigo(new.categoria);
  libre int;
begin
  if tg_op = 'INSERT' and new.codigo is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.categoria is not distinct from old.categoria then
      return new;
    end if;
    if new.codigo::int between r[1] and r[2] then
      return new;
    end if;
  end if;

  select min(s.n) into libre
  from generate_series(r[1], r[2]) as s(n)
  where not exists (
    select 1 from public.productos p
    where p.codigo = lpad(s.n::text, 3, '0') and p.id <> new.id
  );

  if libre is null then
    raise exception 'No hay códigos libres para la categoría %', new.categoria;
  end if;
  new.codigo := lpad(libre::text, 3, '0');
  return new;
end;
$$;

drop trigger if exists trg_productos_asignar_codigo on public.productos;
create trigger trg_productos_asignar_codigo
  before insert or update of categoria on public.productos
  for each row execute function public.fn_productos_asignar_codigo();
