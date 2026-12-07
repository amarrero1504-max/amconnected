"use server";

import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { ensureDemoSeed, ensureSchema, readDemoPins, sql } from "@/lib/db";
import { verifyPin } from "@/lib/pin";
import {
  claimLoginAttempt,
  clearLoginFailures,
  loginThrottleKey,
  noteLoginFailure,
} from "@/lib/rate-limit";
import { clearSession, setSession } from "@/lib/session";
import { assertSetupAuthorized, setupAvailable } from "@/lib/setup-auth";
import { createDemoEmpresas, type CreatedDemo } from "@/lib/setup-demo";

export type LoginState = { error?: string };

const MIN_PIN = 6;
const MAX_PIN = 8;

async function requestSource(): Promise<string> {
  const h = await headers();
  // No confiar en el primer X-Forwarded-For (el cliente puede falsificarlo).
  // Preferir cabeceras del edge; si hay lista, usar el último hop.
  const real = h.get("x-real-ip")?.trim();
  const fwd = h.get("x-forwarded-for");
  const lastFwd = fwd
    ?.split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .at(-1);
  return real || lastFwd || "edge";
}

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  try {
    await ensureSchema();
    await ensureDemoSeed();

    const empresaSlug = String(formData.get("empresa") ?? "").trim();
    const pin = String(formData.get("pin") ?? "").trim();

    if (!empresaSlug || !pin) {
      return { error: "Elige empresa y escribe tu PIN." };
    }
    if (!/^\d+$/.test(pin) || pin.length < MIN_PIN || pin.length > MAX_PIN) {
      return {
        error: `El PIN debe ser numérico de ${MIN_PIN} a ${MAX_PIN} dígitos.`,
      };
    }

    const attemptKey = loginThrottleKey(empresaSlug, await requestSource());
    // Cuenta el intento ANTES de verificar el PIN (bloquea fuerza bruta en paralelo).
    try {
      await claimLoginAttempt(attemptKey);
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
      await noteLoginFailure(attemptKey);
      return { error: "Empresa no encontrada." };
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
      return { error: "PIN incorrecto para esta empresa." };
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

    redirect("/caja");
  } catch (error) {
    unstable_rethrow(error);
    return {
      error:
        error instanceof Error
          ? error.message
          : "No se pudo iniciar sesión. Reintenta.",
    };
  }
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/");
}

export async function listEmpresasDemo() {
  try {
    await ensureDemoSeed();
    return await sql<{ slug: string; nombre: string }>(
      `select slug, nombre from empresas where activa = true order by nombre`,
    );
  } catch {
    // Evita tumbar la página si la DB aún redeploya o falta tabla.
    return [];
  }
}

export async function getLocalDemoHints(): Promise<{
  norte?: string;
  sur?: string;
} | null> {
  try {
    await ensureDemoSeed();
    return await readDemoPins();
  } catch {
    return null;
  }
}

export async function getSetupStatus(): Promise<{
  needsSecret: boolean;
  available: boolean;
  reason?: string;
}> {
  const availability = setupAvailable();
  const insecure =
    process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() === "1";
  return {
    needsSecret: !insecure,
    available: availability.ok,
    reason: availability.ok ? undefined : availability.reason,
  };
}

export type SetupState =
  | { ok: false; error?: string }
  | { ok: true; demo: CreatedDemo };

export async function setupTestEmpresasAction(
  setupSecret: string,
): Promise<SetupState> {
  try {
    await assertSetupAuthorized(setupSecret);
    const demo = await createDemoEmpresas();
    return { ok: true, demo };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "No se pudo crear la prueba",
    };
  }
}
