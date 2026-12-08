-- Amplía el lockdown deny-anon a coberturas CT y tablas de dinero.
-- El host Next usa SUPABASE_SERVICE_ROLE_KEY (bypassa RLS).
-- El SPA accede vía /api/secure/table con cookie de sesión.
--
-- Aplicar DESPUÉS de fix_rls_lockdown_sensitive.sql (o junto con él).

alter table if exists public.pos_cubre_solicitudes enable row level security;
alter table if exists public.rh_recontratacion_pins enable row level security;
alter table if exists public.prestamos enable row level security;
alter table if exists public.prestamos_interarea enable row level security;
alter table if exists public.vales enable row level security;
alter table if exists public.pagares enable row level security;
alter table if exists public.fondo_prestamos_mov enable row level security;

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'pos_cubre_solicitudes',
        'rh_recontratacion_pins',
        'prestamos',
        'prestamos_interarea',
        'vales',
        'pagares',
        'fondo_prestamos_mov'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

do $$
declare
  t text;
  tables text[] := array[
    'pos_cubre_solicitudes',
    'rh_recontratacion_pins',
    'prestamos',
    'prestamos_interarea',
    'vales',
    'pagares',
    'fondo_prestamos_mov'
  ];
begin
  foreach t in array tables
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    begin
      execute format(
        'create policy %I on public.%I for all to anon using (false) with check (false)',
        'deny_anon_' || t, t
      );
    exception
      when duplicate_object then
        null;
    end;
    begin
      execute format(
        'create policy %I on public.%I for all to authenticated using (false) with check (false)',
        'deny_authenticated_' || t, t
      );
    exception
      when duplicate_object then
        null;
    end;
  end loop;
exception
  when undefined_object then
    raise notice 'Rol anon/authenticated no existe; RLS igual queda activo sin grants.';
end $$;

do $$
declare
  t text;
  tables text[] := array[
    'pos_cubre_solicitudes',
    'rh_recontratacion_pins',
    'prestamos',
    'prestamos_interarea',
    'vales',
    'pagares',
    'fondo_prestamos_mov'
  ];
begin
  foreach t in array tables
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
exception
  when insufficient_privilege then
    raise notice 'No se pudo REVOKE (permisos).';
  when undefined_object then
    raise notice 'Rol anon/authenticated ausente.';
end $$;

-- Nunca conceder SELECT de pin_temporal al rol anon.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'pos_cubre_solicitudes'
      and column_name = 'pin_temporal'
  ) then
    revoke select (pin_temporal) on public.pos_cubre_solicitudes from anon, authenticated;
  end if;
exception
  when insufficient_privilege then
    raise notice 'No se pudo revocar pin_temporal.';
  when undefined_object then
    raise notice 'Rol anon/authenticated no existe.';
end $$;

notify pgrst, 'reload schema';
