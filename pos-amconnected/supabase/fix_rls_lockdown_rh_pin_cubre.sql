-- Lockdown RH (PII) y PIN de cubre turno.
-- El host Next usa SUPABASE_SERVICE_ROLE_KEY (bypassa RLS).
-- rh_empleados: el SPA lee vía /api/secure/table (CT solo catálogo cubre_turno, sin PII fiscal).
-- pos_pin_cubre_turno: SOLO /api/secure/cubre-turno (no está en el proxy genérico).
--
-- Aplicar después de fix_rls_lockdown_sensitive.sql y fix_rls_lockdown_money_cubre.sql.

alter table if exists public.rh_empleados enable row level security;
alter table if exists public.pos_pin_cubre_turno enable row level security;

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('rh_empleados', 'pos_pin_cubre_turno')
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

do $$
declare
  t text;
  tables text[] := array['rh_empleados', 'pos_pin_cubre_turno'];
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
  tables text[] := array['rh_empleados', 'pos_pin_cubre_turno'];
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

-- Nunca conceder SELECT de pin al rol anon en cubre turno.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'pos_pin_cubre_turno'
      and column_name = 'pin'
  ) then
    revoke select (pin) on public.pos_pin_cubre_turno from anon, authenticated;
  end if;
exception
  when insufficient_privilege then
    raise notice 'No se pudo revocar pin de pos_pin_cubre_turno.';
  when undefined_object then
    raise notice 'Rol anon/authenticated no existe.';
end $$;

notify pgrst, 'reload schema';
