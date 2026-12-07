-- Tope de intentos de login compartido entre procesos (no solo en memoria).
create table login_attempts (
  attempt_key text primary key,
  fails integer not null default 0 check (fails >= 0),
  window_start timestamptz not null default now(),
  blocked_until timestamptz
);

create index idx_login_attempts_blocked on login_attempts (blocked_until);
