-- Paquetes y suscripciones para vender el POS a otras empresas.
-- Una empresa solo opera en caja si su suscripción está en trial o activa.

create table if not exists planes (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  max_sucursales integer not null check (max_sucursales >= 1),
  max_usuarios integer not null check (max_usuarios >= 1),
  precio_centavos_mes integer not null check (precio_centavos_mes >= 0),
  dias_prueba integer not null default 14 check (dias_prueba >= 0),
  activo boolean not null default true
);

create table if not exists suscripciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null unique references empresas (id) on delete cascade,
  plan_id uuid not null references planes (id) on delete restrict,
  estado text not null check (estado in ('trial', 'activa', 'vencida', 'cancelada')),
  inicia_en timestamptz not null default now(),
  vence_en timestamptz not null,
  creada_en timestamptz not null default now(),
  actualizada_en timestamptz not null default now()
);

create index if not exists idx_suscripciones_estado on suscripciones (estado, vence_en);
create index if not exists idx_suscripciones_plan on suscripciones (plan_id);

-- Planes base (idempotente).
insert into planes (codigo, nombre, max_sucursales, max_usuarios, precio_centavos_mes, dias_prueba)
values
  ('basico', 'Básico', 1, 5, 49900, 14),
  ('pro', 'Pro', 5, 25, 99900, 14),
  ('cadena', 'Cadena', 50, 200, 249900, 14)
on conflict (codigo) do nothing;
