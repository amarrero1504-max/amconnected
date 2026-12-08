-- Lockdown cortes, gastos con evidencia y nómina/asistencias.
-- El host Next usa SUPABASE_SERVICE_ROLE_KEY (bypassa RLS).
-- El SPA accede vía /api/secure/table con cookie de sesión.
--
-- Aplicar después de:
--   fix_rls_lockdown_sensitive.sql
--   fix_rls_lockdown_money_cubre.sql
--   fix_rls_lockdown_rh_pin_cubre.sql

alter table if exists public.cortes_caja enable row level security;
alter table if exists public.cortes_contabilidad_cierres enable row level security;
alter table if exists public.cortes_contabilidad_gastos enable row level security;
alter table if exists public.cortes_contabilidad_estado enable row level security;
alter table if exists public.cortes_contabilidad_folios enable row level security;
alter table if exists public.gastos_evidencia enable row level security;
alter table if exists public.gastos_evidencia_archivos enable row level security;
alter table if exists public.nomina_periodos enable row level security;
alter table if exists public.nomina_lineas enable row level security;
alter table if exists public.asistencias enable row level security;

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'cortes_caja',
        'cortes_contabilidad_cierres',
        'cortes_contabilidad_gastos',
        'cortes_contabilidad_estado',
        'cortes_contabilidad_folios',
        'gastos_evidencia',
        'gastos_evidencia_archivos',
        'nomina_periodos',
        'nomina_lineas',
        'asistencias'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

do $$
declare
  t text;
  tables text[] := array[
    'cortes_caja',
    'cortes_contabilidad_cierres',
    'cortes_contabilidad_gastos',
    'cortes_contabilidad_estado',
    'cortes_contabilidad_folios',
    'gastos_evidencia',
    'gastos_evidencia_archivos',
    'nomina_periodos',
    'nomina_lineas',
    'asistencias'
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
    'cortes_caja',
    'cortes_contabilidad_cierres',
    'cortes_contabilidad_gastos',
    'cortes_contabilidad_estado',
    'cortes_contabilidad_folios',
    'gastos_evidencia',
    'gastos_evidencia_archivos',
    'nomina_periodos',
    'nomina_lineas',
    'asistencias'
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

notify pgrst, 'reload schema';
