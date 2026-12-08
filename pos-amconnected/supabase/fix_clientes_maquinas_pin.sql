-- Columna PIN de acceso Socio (hash HMAC en servidor).
alter table public.clientes_maquinas
  add column if not exists pin_acceso text;

create index if not exists clientes_maquinas_pin_acceso_idx
  on public.clientes_maquinas (pin_acceso)
  where pin_acceso is not null;

notify pgrst, 'reload schema';
