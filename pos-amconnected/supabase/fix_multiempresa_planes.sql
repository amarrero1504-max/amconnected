-- Multiempresa (control plane) para el host pos-amconnected.
-- No modifica el SPA Aba3B: solo tablas nuevas + columna opcional en usuarios.
-- Aplicar en Supabase → SQL Editor.

create table if not exists public.amc_empresas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nombre text not null,
  activa boolean not null default true,
  creada_en timestamptz not null default now()
);

create table if not exists public.amc_planes (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  max_sucursales integer not null check (max_sucursales >= 1),
  max_usuarios integer not null check (max_usuarios >= 1),
  precio_centavos_mes integer not null check (precio_centavos_mes >= 0),
  dias_prueba integer not null default 14 check (dias_prueba >= 0),
  activo boolean not null default true
);

create table if not exists public.amc_suscripciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null unique references public.amc_empresas (id) on delete cascade,
  plan_id uuid not null references public.amc_planes (id) on delete restrict,
  estado text not null check (estado in ('trial', 'activa', 'vencida', 'cancelada')),
  inicia_en timestamptz not null default now(),
  vence_en timestamptz not null,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);

create index if not exists idx_amc_suscripciones_estado
  on public.amc_suscripciones (estado, vence_en);
create index if not exists idx_amc_suscripciones_plan
  on public.amc_suscripciones (plan_id);

insert into public.amc_planes (
  codigo, nombre, max_sucursales, max_usuarios, precio_centavos_mes, dias_prueba
)
values
  ('basico', 'Básico', 1, 5, 49900, 14),
  ('pro', 'Pro', 5, 25, 99900, 14),
  ('cadena', 'Cadena', 50, 200, 249900, 14)
on conflict (codigo) do nothing;

-- Vincula usuarios del POS 3B a una empresa del control plane (nullable = legado mono-empresa).
alter table public.usuarios
  add column if not exists empresa_id uuid references public.amc_empresas (id) on delete set null;

create index if not exists idx_usuarios_empresa_id on public.usuarios (empresa_id);

-- Compatibilidad: empresa default para el POS 3B ya en producción.
-- PINs actuales siguen funcionando con suscripción activa larga.
insert into public.amc_empresas (slug, nombre, activa)
values ('amconnected', 'AMCONNECTED', true)
on conflict (slug) do nothing;

insert into public.amc_suscripciones (
  empresa_id, plan_id, estado, inicia_en, vence_en
)
select e.id, p.id, 'activa', now(), (now() + interval '10 years')
from public.amc_empresas e
cross join public.amc_planes p
where e.slug = 'amconnected'
  and p.codigo = 'cadena'
  and not exists (
    select 1 from public.amc_suscripciones s where s.empresa_id = e.id
  );

update public.usuarios u
set empresa_id = e.id
from public.amc_empresas e
where e.slug = 'amconnected'
  and u.empresa_id is null;

-- Deny-anon: solo el host (service_role) administra el control plane.
alter table public.amc_empresas enable row level security;
alter table public.amc_planes enable row level security;
alter table public.amc_suscripciones enable row level security;

drop policy if exists amc_empresas_deny_anon on public.amc_empresas;
create policy amc_empresas_deny_anon on public.amc_empresas
  for all to anon, authenticated using (false) with check (false);

drop policy if exists amc_planes_deny_anon on public.amc_planes;
create policy amc_planes_deny_anon on public.amc_planes
  for all to anon, authenticated using (false) with check (false);

drop policy if exists amc_suscripciones_deny_anon on public.amc_suscripciones;
create policy amc_suscripciones_deny_anon on public.amc_suscripciones
  for all to anon, authenticated using (false) with check (false);
