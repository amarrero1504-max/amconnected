"use server";

import { redirect } from "next/navigation";
import { ensureDemoSeed, readDemoPins, sql } from "@/lib/db";
import { verifyPin } from "@/lib/pin";
import {
  assertLoginAllowed,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/rate-limit";
import { clearSession, loginAttemptKey, setSession } from "@/lib/session";

export type LoginState = { error?: string };

const MIN_PIN = 6;
const MAX_PIN = 8;

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  await ensureDemoSeed();

  const empresaSlug = String(formData.get("empresa") ?? "").trim();
  const pin = String(formData.get("pin") ?? "").trim();

  if (!empresaSlug || !pin) {
    return { error: "Elige empresa y escribe tu PIN." };
  }
  if (!/^\d+$/.test(pin) || pin.length < MIN_PIN || pin.length > MAX_PIN) {
    return { error: `El PIN debe ser numérico de ${MIN_PIN} a ${MAX_PIN} dígitos.` };
  }

  // Tope por empresa (no por PIN) para frenar fuerza bruta entre cajeros.
  const attemptKey = loginAttemptKey(empresaSlug, "login");
  try {
    assertLoginAllowed(attemptKey);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Demasiados intentos.",
    };
  }

  const empresas = await sql<{ id: string; nombre: string }>(
    `select id, nombre from empresas where slug = $1 and activa = true limit 1`,
    [empresaSlug],
  );
  const empresa = empresas[0];
  if (!empresa) {
    recordLoginFailure(attemptKey);
    return { error: "Empresa no encontrada." };
  }

  // Solo usuarios de ESA empresa. El PIN de otra cadena no entra aquí.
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
    recordLoginFailure(attemptKey);
    return { error: "PIN incorrecto para esta empresa." };
  }

  clearLoginFailures(attemptKey);

  await setSession({
    empresaId: empresa.id,
    empresaNombre: empresa.nombre,
    usuarioId: matched.id,
    usuarioNombre: matched.nombre,
    sucursalId: matched.sucursal_id,
    sucursalNombre: matched.sucursal_nombre,
    rol: matched.rol,
  });

  redirect("/caja");
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/");
}

export async function listEmpresasDemo() {
  await ensureDemoSeed();
  return sql<{ slug: string; nombre: string }>(
    `select slug, nombre from empresas where activa = true order by nombre`,
  );
}

/** Solo local con ALLOW_DEMO_SEED=1; nunca en producción publicada. */
export async function getLocalDemoHints(): Promise<{
  norte?: string;
  sur?: string;
} | null> {
  await ensureDemoSeed();
  return readDemoPins();
}
