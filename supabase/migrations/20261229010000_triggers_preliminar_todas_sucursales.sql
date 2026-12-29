-- Con lotes visibles solo por sucursal (20261210010000), estos triggers deben seguir sumando
-- todos los lotes del preliminar, que puede repartirse entre sucursales.
alter function public.validar_limite_canales() security definer set search_path = public;
alter function public.fn_actualizar_peso_lote_preliminar() security definer set search_path = public;
