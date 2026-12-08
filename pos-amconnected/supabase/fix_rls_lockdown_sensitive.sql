-- Bloquea acceso directo con la anon key a tablas sensibles.
-- El host Next usa SUPABASE_SERVICE_ROLE_KEY (bypassa RLS).
-- Policies explícitas DENY para anon/authenticated (revisión de seguridad).
-- Ampliar con: fix_rls_lockdown_money_cubre.sql (vales, préstamos, coberturas CT).

-- Socios
alter table if exists public.clientes_maquinas enable row level security;
alter table if exists public.clientes_maquinas_moneda enable row level security;

-- Usuarios / PINs / roles
alter table if exists public.usuarios enable row level security;

-- Efectivo en ruta / repartidores
alter table if exists public.repartidores enable row level security;
alter table if exists public.transito_efectivo enable row level security;

-- Notificaciones
alter table if exists public.contabilidad_notificaciones enable row level security;

-- Autorización fuera de horario (si existe)
alter table if exists public.pos_autorizacion_turno_fh enable row level security;

-- Quitar policies heredadas sobre estas tablas.
do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'clientes_maquinas',
        'clientes_maquinas_moneda',
        'usuarios',
        'repartidores',
        'transito_efectivo',
        'contabilidad_notificaciones',
        'pos_autorizacion_turno_fh'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- Policies DENY explícitas (USING false) para anon y authenticated.
do $$
declare
  t text;
  tables text[] := array[
    'clientes_maquinas',
    'clientes_maquinas_moneda',
    'usuarios',
    'repartidores',
    'transito_efectivo',
    'contabilidad_notificaciones',
    'pos_autorizacion_turno_fh'
  ];
begin
  foreach t in array tables
  loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format(
      'create policy %I on public.%I for all to anon using (false) with check (false)',
      'deny_anon_' || t, t
    );
    execute format(
      'create policy %I on public.%I for all to authenticated using (false) with check (false)',
      'deny_authenticated_' || t, t
    );
  end loop;
exception
  when undefined_object then
    raise notice 'Rol anon/authenticated no existe; RLS igual queda activo sin grants.';
  when duplicate_object then
    raise notice 'Policy deny ya existía.';
end $$;

-- Revocar privilegios de tabla al rol anon (defensa en profundidad).
do $$
declare
  t text;
  tables text[] := array[
    'clientes_maquinas',
    'clientes_maquinas_moneda',
    'usuarios',
    'repartidores',
    'transito_efectivo',
    'contabilidad_notificaciones',
    'pos_autorizacion_turno_fh'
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

-- Nunca conceder SELECT de columnas de PIN al rol anon.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'usuarios' and column_name = 'pin'
  ) then
    revoke select (pin) on public.usuarios from anon, authenticated;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'clientes_maquinas' and column_name = 'pin_acceso'
  ) then
    revoke select (pin_acceso) on public.clientes_maquinas from anon, authenticated;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'repartidores' and column_name = 'pin'
  ) then
    revoke select (pin) on public.repartidores from anon, authenticated;
  end if;
exception
  when insufficient_privilege then
    raise notice 'No se pudieron revocar columnas PIN.';
  when undefined_object then
    raise notice 'Rol anon/authenticated no existe.';
end $$;

notify pgrst, 'reload schema';
