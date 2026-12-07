-- RLS sin set_config('app.empresa_id') deja ciegas las consultas de login/setup
-- si el rol de la app no es dueño. El aislamiento real sigue en el DAL.
-- Se desactiva hasta cablear set_config en cada request con sesión.

alter table if exists venta_items disable row level security;
alter table if exists ventas disable row level security;
alter table if exists productos disable row level security;
alter table if exists usuarios disable row level security;
alter table if exists sucursales disable row level security;
alter table if exists empresas disable row level security;

drop policy if exists empresas_isolation on empresas;
drop policy if exists sucursales_isolation on sucursales;
drop policy if exists usuarios_isolation on usuarios;
drop policy if exists productos_isolation on productos;
drop policy if exists ventas_isolation on ventas;
drop policy if exists venta_items_isolation on venta_items;
