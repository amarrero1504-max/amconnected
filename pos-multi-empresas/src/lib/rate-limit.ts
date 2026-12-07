import "server-only";

import { sql } from "./db";

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 1000;

export async function assertLoginAllowed(key: string): Promise<void> {
  const rows = await sql<{ blocked_until: string | null }>(
    `select blocked_until::text
     from login_attempts
     where attempt_key = $1
       and blocked_until is not null
       and blocked_until > now()`,
    [key],
  );
  if (rows[0]?.blocked_until) {
    const until = Date.parse(rows[0].blocked_until);
    const mins = Number.isNaN(until)
      ? 5
      : Math.max(1, Math.ceil((until - Date.now()) / 60000));
    throw new Error(`Demasiados intentos. Espera ${mins} min.`);
  }
}

/** Incremento atómico bajo bloqueo de fila: evita la carrera check-then-act. */
export async function recordLoginFailure(key: string): Promise<void> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);
  const blockUntil = new Date(now.getTime() + BLOCK_MS);

  const rows = await sql<{
    fails: number;
    blocked_until: string | null;
  }>(
    `insert into login_attempts (attempt_key, fails, window_start, blocked_until)
     values ($1, 1, $2::timestamptz, null)
     on conflict (attempt_key) do update set
       fails = case
         when login_attempts.blocked_until is not null
           and login_attempts.blocked_until > now()
           then login_attempts.fails
         when login_attempts.window_start < $3::timestamptz then 1
         else login_attempts.fails + 1
       end,
       window_start = case
         when login_attempts.blocked_until is not null
           and login_attempts.blocked_until > now()
           then login_attempts.window_start
         when login_attempts.window_start < $3::timestamptz then $2::timestamptz
         else login_attempts.window_start
       end,
       blocked_until = case
         when login_attempts.blocked_until is not null
           and login_attempts.blocked_until > now()
           then login_attempts.blocked_until
         when login_attempts.window_start < $3::timestamptz then null
         when login_attempts.fails + 1 >= $4 then $5::timestamptz
         else null
       end
     returning fails, blocked_until::text`,
    [
      key,
      now.toISOString(),
      windowStart.toISOString(),
      MAX_FAILS,
      blockUntil.toISOString(),
    ],
  );

  const row = rows[0];
  if (row?.blocked_until) {
    const until = Date.parse(row.blocked_until);
    if (!Number.isNaN(until) && until > Date.now()) {
      const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));
      throw new Error(`Demasiados intentos. Espera ${mins} min.`);
    }
  }
}

export async function clearLoginFailures(key: string): Promise<void> {
  await sql(`delete from login_attempts where attempt_key = $1`, [key]);
}
