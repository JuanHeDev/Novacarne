-- Origen de canales (nacionales/extranjeros) y cabezas de cerdo por lote de entrada.
-- Los lotes existentes quedan en null: no se inventan datos.
alter table public.lotes_entrada
  add column if not exists canales_nacionales integer check (canales_nacionales >= 0),
  add column if not exists canales_extranjeros integer check (canales_extranjeros >= 0),
  add column if not exists cabezas_cantidad integer check (cabezas_cantidad >= 0),
  add column if not exists cabezas_kg numeric(12,3) check (cabezas_kg >= 0);
