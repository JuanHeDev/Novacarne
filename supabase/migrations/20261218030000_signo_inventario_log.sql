-- El kardex (inventario_log) suma con signo: entradas +, salidas -.
-- Las salidas de despiece y las mermas se guardaban en positivo, por eso el inventario por fecha
-- restaba de más (ej. -16 de canal). Se normaliza el signo al insertar y se corrigen los registros existentes.
create or replace function public.fn_signo_inventario_log()
returns trigger
language plpgsql
as $$
begin
  if NEW.tipo_movimiento in ('despiece_salida', 'merma') then
    NEW.cantidad := -abs(NEW.cantidad);
  end if;
  return NEW;
end;
$$;

drop trigger if exists tr_signo_inventario_log on public.inventario_log;
create trigger tr_signo_inventario_log
  before insert on public.inventario_log
  for each row execute function public.fn_signo_inventario_log();

update public.inventario_log
set cantidad = -abs(cantidad)
where tipo_movimiento in ('despiece_salida', 'merma') and cantidad > 0;
