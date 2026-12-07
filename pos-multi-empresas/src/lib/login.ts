import "server-only";

import { ensureDemoSeed, ensureSchema, sql } from "@/lib/db";
import { verifyPin } from "@/lib/pin";
import {
  claimLoginAttempt,
  clearLoginFailures,
  loginThrottleKey,
  noteLoginFailure,
} from "@/lib/rate-limit";
import { setSession } from "@/lib/session";

const MIN_PIN = 6;
const MAX_PIN = 8;

export async function performLogin(input: {
  empresaSlug: string;
  pin: string;
  source: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureSchema();
  await ensureDemoSeed();

  const empresaSlug = input.empresaSlug.trim();
  const pin = input.pin.trim();

  if (!empresaSlug || !pin) {
    return { ok: false, error: "Elige empresa y escribe tu PIN." };
  }
  if (!/^\d+$/.test(pin) || pin.length < MIN_PIN || pin.length > MAX_PIN) {
    return {
      ok: false,
      error: `El PIN debe ser numérico de ${MIN_PIN} a ${MAX_PIN} dígitos.`,
    };
  }

  const attemptKey = loginThrottleKey(empresaSlug, input.source);
  try {
    await claimLoginAttempt(attemptKey);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Demasiados intentos.",
    };
  }

  const empresas = await sql<{ id: string; nombre: string }>(
    `select id, nombre from empresas where slug = $1 and activa = true limit 1`,
    [empresaSlug],
  );
  const empresa = empresas[0];
  if (!empresa) {
    await noteLoginFailure(attemptKey);
    return { ok: false, error: "Empresa no encontrada." };
  }

  const usuarios = await sql<{
    id: string;
    nombre: string;
    pin_hash: string;
    rol: "cajero" | "admin";
    sucursal_id: string;
    sucursal_nombre: string;
  }>(
    `select u.id, u.nombre, u.pin_hash, u.rol, u.sucursal_id, s.nombre as sucursal_nombre
     from usuarios u
     join sucursales s on s.id = u.sucursal_id and s.empresa_id = u.empresa_id
     where u.empresa_id = $1 and u.activo = true`,
    [empresa.id],
  );

  let matched: (typeof usuarios)[number] | null = null;
  for (const user of usuarios) {
    if (await verifyPin(pin, user.pin_hash)) {
      matched = user;
      break;
    }
  }

  if (!matched) {
    await noteLoginFailure(attemptKey);
    return { ok: false, error: "PIN incorrecto para esta empresa." };
  }

  await clearLoginFailures(attemptKey);
  await setSession({
    empresaId: String(empresa.id),
    empresaNombre: empresa.nombre,
    usuarioId: String(matched.id),
    usuarioNombre: matched.nombre,
    sucursalId: String(matched.sucursal_id),
    sucursalNombre: matched.sucursal_nombre,
    rol: matched.rol,
  });

  return { ok: true };
}

export function sourceFromHeaders(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  const fwd = headers.get("x-forwarded-for");
  const lastFwd = fwd
    ?.split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .at(-1);
  return real || lastFwd || "edge";
}
