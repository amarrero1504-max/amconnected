-- Presencia en línea por sucursal (latido de caja / central).
-- Opcional: sin esta tabla el login sigue funcionando; solo no se ven puntos “en línea”.

create table if not exists public.pos_presencia_sucursal (
  sucursal_id text primary key,
  last_seen timestamptz not null default now(),
  usuario_nombre text,
  dispositivo_id text
);

create index if not exists pos_presencia_sucursal_last_seen_idx
  on public.pos_presencia_sucursal (last_seen);

notify pgrst, 'reload schema';
