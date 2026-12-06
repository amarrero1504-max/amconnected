-- Refuerzo de aislamiento en Postgres / Supabase.
-- Aplicar después del esquema base cuando el rol de la app NO sea superusuario.
-- Antes de cada request de negocio:
--   select set_config('app.empresa_id', '<uuid-de-sesion>', true);

alter table empresas enable row level security;
alter table sucursales enable row level security;
alter table usuarios enable row level security;
alter table productos enable row level security;
alter table ventas enable row level security;
alter table venta_items enable row level security;

drop policy if exists empresas_isolation on empresas;
drop policy if exists sucursales_isolation on sucursales;
drop policy if exists usuarios_isolation on usuarios;
drop policy if exists productos_isolation on productos;
drop policy if exists ventas_isolation on ventas;
drop policy if exists venta_items_isolation on venta_items;

create policy empresas_isolation on empresas
  for all
  using (
    current_setting('app.empresa_id', true) is not null
    and current_setting('app.empresa_id', true) <> ''
    and id::text = current_setting('app.empresa_id', true)
  )
  with check (id::text = current_setting('app.empresa_id', true));

create policy sucursales_isolation on sucursales
  for all
  using (empresa_id::text = current_setting('app.empresa_id', true))
  with check (empresa_id::text = current_setting('app.empresa_id', true));

create policy usuarios_isolation on usuarios
  for all
  using (empresa_id::text = current_setting('app.empresa_id', true))
  with check (empresa_id::text = current_setting('app.empresa_id', true));

create policy productos_isolation on productos
  for all
  using (empresa_id::text = current_setting('app.empresa_id', true))
  with check (empresa_id::text = current_setting('app.empresa_id', true));

create policy ventas_isolation on ventas
  for all
  using (empresa_id::text = current_setting('app.empresa_id', true))
  with check (empresa_id::text = current_setting('app.empresa_id', true));

create policy venta_items_isolation on venta_items
  for all
  using (empresa_id::text = current_setting('app.empresa_id', true))
  with check (empresa_id::text = current_setting('app.empresa_id', true));
