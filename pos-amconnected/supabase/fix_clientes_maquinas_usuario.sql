-- Vínculo opcional a usuarios (no usar como session.userId de Socio).
alter table public.clientes_maquinas
  add column if not exists usuario_id uuid;

notify pgrst, 'reload schema';
