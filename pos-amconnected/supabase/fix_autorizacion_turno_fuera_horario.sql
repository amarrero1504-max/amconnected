-- Autorización de entrada fuera de horario (admin/gerente → empleado).
-- Escrituras solo desde el host (service role); no confiar en la anon key del browser.

create table if not exists public.pos_autorizacion_turno_fh (
  usuario_id text not null,
  sucursal_id text not null,
  admin_id text,
  admin_nombre text,
  otorgado_en timestamptz not null default now(),
  expira_en timestamptz not null,
  primary key (usuario_id, sucursal_id)
);

create index if not exists pos_autorizacion_turno_fh_expira_idx
  on public.pos_autorizacion_turno_fh (expira_en);

-- Solo el host (service role) escribe/lee; la anon key queda bloqueada.
alter table public.pos_autorizacion_turno_fh enable row level security;

notify pgrst, 'reload schema';
