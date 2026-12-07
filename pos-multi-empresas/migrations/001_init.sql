-- POS multi-tenant: cada fila de negocio lleva empresa_id.
-- El Data Access Layer exige empresa_id de la sesión en cada consulta.
-- Políticas RLS de refuerzo (Postgres real): ver docs/rls-postgres.sql
-- (migrate.mjs las aplica cuando hay DATABASE_URL; el DAL sigue filtrando por empresa_id).

create table empresas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nombre text not null,
  activa boolean not null default true,
  creada_en timestamptz not null default now()
);

create table sucursales (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  codigo text not null,
  nombre text not null,
  activa boolean not null default true,
  unique (empresa_id, codigo)
);

create table usuarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sucursal_id uuid not null references sucursales (id) on delete restrict,
  nombre text not null,
  pin_hash text not null,
  rol text not null check (rol in ('cajero', 'admin')),
  activo boolean not null default true,
  unique (empresa_id, nombre)
);

create table productos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  codigo text not null,
  nombre text not null,
  precio_centavos integer not null check (precio_centavos >= 0),
  stock integer not null default 0 check (stock >= 0),
  activo boolean not null default true,
  unique (empresa_id, codigo)
);

create table ventas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  sucursal_id uuid not null references sucursales (id) on delete restrict,
  usuario_id uuid not null references usuarios (id) on delete restrict,
  total_centavos integer not null check (total_centavos >= 0),
  creada_en timestamptz not null default now()
);

create table venta_items (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas (id) on delete cascade,
  venta_id uuid not null references ventas (id) on delete cascade,
  producto_id uuid not null references productos (id) on delete restrict,
  cantidad integer not null check (cantidad > 0),
  precio_centavos integer not null check (precio_centavos >= 0),
  subtotal_centavos integer not null check (subtotal_centavos >= 0)
);

create index idx_sucursales_empresa on sucursales (empresa_id);
create index idx_usuarios_empresa on usuarios (empresa_id);
create index idx_productos_empresa_codigo on productos (empresa_id, codigo);
create index idx_ventas_empresa on ventas (empresa_id, creada_en desc);
create index idx_venta_items_empresa on venta_items (empresa_id, venta_id);
