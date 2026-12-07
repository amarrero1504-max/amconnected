import "server-only";

import { sql } from "./db";

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 1000;

/**
 * Comprueba y, si hace falta, registra el intento en una sola lectura/escritura.
 * Usa la tabla login_attempts para compartir el tope entre instancias.
 */
export async function assertLoginAllowed(key: string): Promise<void> {
  const rows = await sql<{
    fails: number;
    window_start: string;
    blocked_until: string | null;
  }>(
    `select fails, window_start::text, blocked_until::text
     from login_attempts where attempt_key = $1`,
    [key],
  );
  const row = rows[0];
  if (!row) return;

  const now = Date.now();
  if (row.blocked_until) {
    const until = Date.parse(row.blocked_until);
    if (!Number.isNaN(until) && until > now) {
      const mins = Math.ceil((until - now) / 60000);
      throw new Error(`Demasiados intentos. Espera ${mins} min.`);
    }
  }
}

export async function recordLoginFailure(key: string): Promise<void> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);

  await sql(
    `insert into login_attempts (attempt_key, fails, window_start, blocked_until)
     values ($1, 1, $2::timestamptz, null)
     on conflict (attempt_key) do update set
       fails = case
         when login_attempts.window_start < $3::timestamptz then 1
         else login_attempts.fails + 1
       end,
       window_start = case
         when login_attempts.window_start < $3::timestamptz then $2::timestamptz
         else login_attempts.window_start
       end,
       blocked_until = case
         when login_attempts.window_start < $3::timestamptz then null
         when login_attempts.fails + 1 >= $4 then $5::timestamptz
         else login_attempts.blocked_until
       end`,
    [
      key,
      now.toISOString(),
      windowStart.toISOString(),
      MAX_FAILS,
      new Date(now.getTime() + BLOCK_MS).toISOString(),
    ],
  );
}

export async function clearLoginFailures(key: string): Promise<void> {
  await sql(`delete from login_attempts where attempt_key = $1`, [key]);
}
