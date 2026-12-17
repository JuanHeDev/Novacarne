-- Los lotes capturados antes no guardaban peso_bruto, por eso peso_total_lote (generada) quedaba NULL.
-- Se rellena desde la suma de pesos_canales (ya netos de tara por canal).
update public.lotes_entrada le
set peso_bruto = t.total
from (
  select le2.id, sum((p->>'peso')::numeric) as total
  from public.lotes_entrada le2
  cross join lateral jsonb_array_elements(le2.pesos_canales) p
  where le2.peso_bruto is null and le2.pesos_canales is not null
  group by le2.id
) t
where le.id = t.id;
