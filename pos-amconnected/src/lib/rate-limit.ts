import "server-only";
import { createHash } from "node:crypto";

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 1000;
const MIN_PIN_LEN = 3;
const MAX_PIN_LEN = 12;

type Attempt = {
  fails: number;
  windowStart: number;
  blockedUntil: number | null;
};

type G = typeof globalThis & { __posAmcLoginAttempts?: Map<string, Attempt> };

function store(): Map<string, Attempt> {
  const g = globalThis as G;
  g.__posAmcLoginAttempts ??= new Map();
  return g.__posAmcLoginAttempts;
}

export function loginSourceKey(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = request.headers.get("x-real-ip")?.trim();
  const ip = fwd || real || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

export function assertPinShape(pin: string): void {
  const p = String(pin || "").trim();
  if (!/^\d+$/.test(p) || p.length < MIN_PIN_LEN || p.length > MAX_PIN_LEN) {
    throw new Error(
      `El PIN debe ser numérico (${MIN_PIN_LEN} a ${MAX_PIN_LEN} dígitos).`,
    );
  }
}

function blockMessage(untilMs: number): string {
  const mins = Math.max(1, Math.ceil((untilMs - Date.now()) / 60000));
  return `Demasiados intentos. Espera ${mins} min.`;
}

/** Antes de verificar el PIN: bloquea si hay demasiados fallos. */
export function claimLoginAttempt(key: string): void {
  const now = Date.now();
  const map = store();
  const row = map.get(key);

  if (!row) {
    map.set(key, { fails: 0, windowStart: now, blockedUntil: null });
    return;
  }

  if (row.blockedUntil != null && row.blockedUntil > now) {
    throw new Error(blockMessage(row.blockedUntil));
  }

  const windowExpired = row.windowStart < now - WINDOW_MS;
  if (windowExpired || (row.blockedUntil != null && row.blockedUntil <= now)) {
    map.set(key, { fails: 0, windowStart: now, blockedUntil: null });
  }
}

export function noteLoginFailure(key: string): void {
  const now = Date.now();
  const map = store();
  const row = map.get(key) ?? {
    fails: 0,
    windowStart: now,
    blockedUntil: null,
  };

  if (row.windowStart < now - WINDOW_MS) {
    map.set(key, { fails: 1, windowStart: now, blockedUntil: null });
    return;
  }

  const fails = row.fails + 1;
  if (fails >= MAX_FAILS) {
    map.set(key, {
      fails,
      windowStart: row.windowStart,
      blockedUntil: now + BLOCK_MS,
    });
    return;
  }
  map.set(key, { ...row, fails });
}

export function clearLoginFailures(key: string): void {
  store().delete(key);
}

/** Respuesta de usuario sin campos sensibles. */
export function publicUser(user: Record<string, unknown>) {
  const {
    pin: _pin,
    dispositivo_id: _d1,
    dispositivo_id_2: _d2,
    ...rest
  } = user;
  return rest;
}
