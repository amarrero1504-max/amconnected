import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 1000;
export const MIN_PIN_LEN = 3;
export const MAX_PIN_LEN = 12;

type Attempt = {
  fails: number;
  windowStart: number;
  blockedUntil: number | null;
};

type G = typeof globalThis & {
  __posAmcLoginAttempts?: Map<string, Attempt>;
  __posAmcRevokedSessions?: Map<string, number>;
};

function store(): Map<string, Attempt> {
  const g = globalThis as G;
  g.__posAmcLoginAttempts ??= new Map();
  return g.__posAmcLoginAttempts;
}

function revokedStore(): Map<string, number> {
  const g = globalThis as G;
  g.__posAmcRevokedSessions ??= new Map();
  return g.__posAmcRevokedSessions;
}

/**
 * Clave de rate-limit por IP del peer.
 * Nunca confiar en X-Real-IP (el cliente puede enviarlo).
 * Con X-Forwarded-For, usar solo el ÚLTIMO hop (el que añade el proxy de confianza).
 */
export function loginSourceKey(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  let ip = "";
  if (fwd) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    ip = parts.length ? parts[parts.length - 1] : "";
  }
  if (!ip) ip = "unknown";
  return createHash("sha256").update(`ip:${ip}`).digest("hex").slice(0, 32);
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

/** Pepper de servidor para hashear PINs (nunca el PIN en claro en queries). */
function pinPepper(): string {
  const fromEnv = process.env.SESSION_PASSWORD?.trim() || "";
  if (fromEnv.length >= 16) return `pin:${fromEnv}`;
  throw new Error("SESSION_PASSWORD requerido para hashear PINs.");
}

/** Peppers adicionales para migrar hashes antiguos (rotación / legacy). */
function pinPeppers(): string[] {
  const primary = pinPepper();
  const extra: string[] = [];
  const legacy = process.env.SESSION_PASSWORD_LEGACY?.trim() || "";
  if (legacy.length >= 16) extra.push(`pin:${legacy}`);
  // Pepper usado en builds tempranos antes de exigir SESSION_PASSWORD.
  extra.push("pin:pos-amconnected-dev-pepper");
  return [primary, ...extra.filter((p) => p !== primary)];
}

function hashWithPepper(pin: string, pepper: string): string {
  return createHmac("sha256", pepper).update(String(pin).trim()).digest("hex");
}

/** Hash irreversible del PIN para guardar/buscar (HMAC-SHA256 + pepper actual). */
export function hashPin(pin: string): string {
  return hashWithPepper(pin, pinPepper());
}

/** Todos los hashes posibles (pepper actual + legacy) para lookup. */
export function hashPinCandidates(pin: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const pepper of pinPeppers()) {
    const h = hashWithPepper(pin, pepper);
    if (!seen.has(h)) {
      seen.add(h);
      out.push(h);
    }
  }
  return out;
}

export function pinsMatch(stored: string | null | undefined, candidate: string): boolean {
  const a = String(stored || "");
  const b = String(candidate || "");
  if (!a || !b) return false;
  // Preferir comparar hashes (incluye peppers legacy); también acepta plaintext.
  for (const candHash of hashPinCandidates(b)) {
    try {
      if (a.length === candHash.length && timingSafeEqual(Buffer.from(a), Buffer.from(candHash))) {
        return true;
      }
    } catch {
      /* fall through */
    }
  }
  // Legacy plaintext en DB: comparar en memoria (no en la query).
  try {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export function isHashedPinValue(value: string | null | undefined): boolean {
  return /^[a-f0-9]{64}$/i.test(String(value || ""));
}

export function publicUser(user: Record<string, unknown>) {
  const {
    pin: _pin,
    dispositivo_id: _d1,
    dispositivo_id_2: _d2,
    dispositivo_vinculado_at: _d3,
    ...rest
  } = user;
  return rest;
}

/** Campos mínimos para respuestas de resolve-pin. */
export function minimalUser(user: Record<string, unknown>) {
  return {
    id: user.id,
    nombre: user.nombre,
    rol: user.rol,
    sucursal_id: user.sucursal_id,
    activo: user.activo,
    es_admin_principal: user.es_admin_principal === true,
    tipo_empleado: user.tipo_empleado,
    empresa_id: user.empresa_id ?? null,
  };
}

export function revokeSession(jti: string, ttlMs = 12 * 60 * 60 * 1000): void {
  revokedStore().set(jti, Date.now() + ttlMs);
}

export function isSessionRevoked(jti: string | undefined | null): boolean {
  if (!jti) return false;
  const map = revokedStore();
  const until = map.get(jti);
  if (until == null) return false;
  if (until <= Date.now()) {
    map.delete(jti);
    return false;
  }
  return true;
}
