-- Socio / clientes máquinas (white-label).
-- Ejecutar en el SQL editor de Supabase si aparece:
-- "Could not find the table 'public.clientes_maquinas' in the schema cache"

create extension if not exists "pgcrypto";

create table if not exists public.clientes_maquinas (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  nombre text not null,
  negocio text,
  contacto text,
  telefono text,
  notas text,
  activo boolean not null default true,
  moneda_base numeric not null default 10000,
  pct_descuento numeric not null default 0.15,
  pct_empresa numeric not null default 0.6,
  pct_cliente numeric not null default 0.4,
  usuario_id uuid,
  pin_acceso text,
  sucursal_sintetica text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists clientes_maquinas_slug_uidx
  on public.clientes_maquinas (slug);

create index if not exists clientes_maquinas_activo_idx
  on public.clientes_maquinas (activo);

create index if not exists clientes_maquinas_pin_acceso_idx
  on public.clientes_maquinas (pin_acceso)
  where pin_acceso is not null;

create table if not exists public.clientes_maquinas_moneda (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes_maquinas (id) on delete cascade,
  fecha date,
  monto_base numeric,
  monto_empresa numeric,
  monto_cliente numeric,
  pct_descuento numeric,
  pct_empresa numeric,
  pct_cliente numeric,
  notas text,
  created_at timestamptz not null default now()
);

create index if not exists clientes_maquinas_moneda_cliente_idx
  on public.clientes_maquinas_moneda (cliente_id);

-- Acceso solo vía service role del host (ver también fix_rls_lockdown_sensitive.sql).
alter table public.clientes_maquinas enable row level security;
alter table public.clientes_maquinas_moneda enable row level security;

drop policy if exists deny_anon_clientes_maquinas on public.clientes_maquinas;
drop policy if exists deny_authenticated_clientes_maquinas on public.clientes_maquinas;
drop policy if exists deny_anon_clientes_maquinas_moneda on public.clientes_maquinas_moneda;
drop policy if exists deny_authenticated_clientes_maquinas_moneda on public.clientes_maquinas_moneda;

create policy deny_anon_clientes_maquinas on public.clientes_maquinas
  for all to anon using (false) with check (false);
create policy deny_authenticated_clientes_maquinas on public.clientes_maquinas
  for all to authenticated using (false) with check (false);
create policy deny_anon_clientes_maquinas_moneda on public.clientes_maquinas_moneda
  for all to anon using (false) with check (false);
create policy deny_authenticated_clientes_maquinas_moneda on public.clientes_maquinas_moneda
  for all to authenticated using (false) with check (false);

revoke all on table public.clientes_maquinas from anon, authenticated;
revoke all on table public.clientes_maquinas_moneda from anon, authenticated;

notify pgrst, 'reload schema';
