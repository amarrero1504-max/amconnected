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
import { assertSuscripcionVigente } from "@/lib/suscripciones";

/** Como en POS 3B: PIN numérico corto; sin forzar 6–8. */
const MIN_PIN = 3;
const MAX_PIN = 12;

export async function performLogin(input: {
  sucursalId: string;
  pin: string;
  source: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureSchema();
  await ensureDemoSeed();

  const sucursalId = input.sucursalId.trim();
  const pin = input.pin.trim();

  if (!sucursalId || !pin) {
    return { ok: false, error: "Elige la tienda y escribe tu PIN." };
  }
  if (!/^\d+$/.test(pin) || pin.length < MIN_PIN || pin.length > MAX_PIN) {
    return {
      ok: false,
      error: `El PIN debe ser numérico (${MIN_PIN} a ${MAX_PIN} dígitos).`,
    };
  }

  const tiendas = await sql<{
    id: string;
    nombre: string;
    empresa_id: string;
    empresa_slug: string;
    empresa_nombre: string;
  }>(
    `select s.id, s.nombre, s.empresa_id, e.slug as empresa_slug, e.nombre as empresa_nombre
     from sucursales s
     join empresas e on e.id = s.empresa_id
     where s.id = $1::uuid and s.activa = true and e.activa = true
     limit 1`,
    [sucursalId],
  );
  const tienda = tiendas[0];
  if (!tienda) {
    return { ok: false, error: "Tienda no encontrada." };
  }

  try {
    await assertSuscripcionVigente(String(tienda.empresa_id));
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Suscripción no vigente para esta empresa.",
    };
  }

  const attemptKey = loginThrottleKey(tienda.empresa_slug, input.source);
  try {
    await claimLoginAttempt(attemptKey);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Demasiados intentos.",
    };
  }

  const usuarios = await sql<{
    id: string;
    nombre: string;
    pin_hash: string;
    rol: "cajero" | "admin";
    sucursal_id: string;
  }>(
    `select u.id, u.nombre, u.pin_hash, u.rol, u.sucursal_id
     from usuarios u
     where u.empresa_id = $1 and u.activo = true`,
    [tienda.empresa_id],
  );

  let matched: (typeof usuarios)[number] | null = null;
  for (const user of usuarios) {
    const pinOk = await verifyPin(pin, user.pin_hash);
    if (!pinOk) continue;
    // Igual que 3B: admin entra a cualquier tienda de la cadena; cajero solo a la suya.
    if (user.rol === "admin" || String(user.sucursal_id) === String(tienda.id)) {
      matched = user;
      break;
    }
  }

  if (!matched) {
    await noteLoginFailure(attemptKey);
    return { ok: false, error: "PIN incorrecto para esta tienda." };
  }

  await clearLoginFailures(attemptKey);
  await setSession({
    empresaId: String(tienda.empresa_id),
    empresaNombre: tienda.empresa_nombre,
    usuarioId: String(matched.id),
    usuarioNombre: matched.nombre,
    sucursalId: String(tienda.id),
    sucursalNombre: tienda.nombre,
    rol: matched.rol,
  });

  return { ok: true };
}

export function sourceFromHeaders(headers: Headers): string {
  // Preferir el último X-Forwarded-For (proxy); no confiar primero en X-Real-IP del cliente.
  const fwd = headers.get("x-forwarded-for");
  const lastFwd = fwd
    ?.split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .at(-1);
  return lastFwd || headers.get("x-real-ip")?.trim() || "edge";
}
