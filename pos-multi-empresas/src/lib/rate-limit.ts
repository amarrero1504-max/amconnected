import "server-only";

import { createHash } from "node:crypto";
import { sql, withTransaction } from "./db";

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 1000;

/** Clave de tope: empresa + origen (IP/huella), no solo el slug. */
export function loginThrottleKey(empresaSlug: string, source: string): string {
  const src = source.trim() || "unknown";
  return createHash("sha256")
    .update(`${empresaSlug.trim().toLowerCase()}\0${src}`)
    .digest("hex")
    .slice(0, 32);
}

function blockMessage(untilMs: number): string {
  const mins = Math.max(1, Math.ceil((untilMs - Date.now()) / 60000));
  return `Demasiados intentos. Espera ${mins} min.`;
}

/**
 * Reserva un intento ANTES de verificar el PIN.
 * Usa FOR UPDATE para serializar peticiones paralelas.
 */
export async function claimLoginAttempt(key: string): Promise<void> {
  const now = Date.now();
  await withTransaction(async (query) => {
    const rows = await query<{
      fails: number;
      window_start: string;
      blocked_until: string | null;
    }>(
      `select fails, window_start::text, blocked_until::text
       from login_attempts
       where attempt_key = $1
       for update`,
      [key],
    );
    const row = rows[0];

    if (!row) {
      await query(
        `insert into login_attempts (attempt_key, fails, window_start, blocked_until)
         values ($1, 1, $2::timestamptz, null)`,
        [key, new Date(now).toISOString()],
      );
      return;
    }

    const blockedUntil = row.blocked_until
      ? Date.parse(row.blocked_until)
      : NaN;
    if (!Number.isNaN(blockedUntil) && blockedUntil > now) {
      throw new Error(blockMessage(blockedUntil));
    }

    const windowStart = Date.parse(row.window_start);
    const windowExpired =
      Number.isNaN(windowStart) || windowStart < now - WINDOW_MS;
    const blockExpired =
      row.blocked_until != null &&
      !Number.isNaN(blockedUntil) &&
      blockedUntil <= now;

    let fails = row.fails;
    if (windowExpired || blockExpired) {
      fails = 1;
      await query(
        `update login_attempts
         set fails = 1, window_start = $2::timestamptz, blocked_until = null
         where attempt_key = $1`,
        [key, new Date(now).toISOString()],
      );
      return;
    }

    if (fails >= MAX_FAILS) {
      const until = new Date(now + BLOCK_MS);
      await query(
        `update login_attempts set blocked_until = $2::timestamptz where attempt_key = $1`,
        [key, until.toISOString()],
      );
      throw new Error(blockMessage(until.getTime()));
    }

    fails += 1;
    await query(
      `update login_attempts set fails = $2 where attempt_key = $1`,
      [key, fails],
    );
  });
}

/** Tras PIN incorrecto: si se alcanzó el tope, activa bloqueo. */
export async function noteLoginFailure(key: string): Promise<void> {
  const now = Date.now();
  await withTransaction(async (query) => {
    const rows = await query<{ fails: number }>(
      `select fails from login_attempts where attempt_key = $1 for update`,
      [key],
    );
    const fails = rows[0]?.fails ?? 0;
    if (fails >= MAX_FAILS) {
      const until = new Date(now + BLOCK_MS);
      await query(
        `update login_attempts set blocked_until = $2::timestamptz where attempt_key = $1`,
        [key, until.toISOString()],
      );
    }
  });
}

export async function clearLoginFailures(key: string): Promise<void> {
  await sql(`delete from login_attempts where attempt_key = $1`, [key]);
}
