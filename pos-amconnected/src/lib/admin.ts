import "server-only";
import type { PosAmcSession } from "@/lib/session";
import { getSupabaseServer } from "@/lib/supabase-server";
import { esAdmin } from "@/lib/session";

const PATRONES = ["amr", "andres", "marrero"];

function normalizarNombre(nombre: string | null | undefined): string {
  return String(nombre || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function nombreEsAdminPrincipal(nombre: string | null | undefined): boolean {
  const n = normalizarNombre(nombre);
  if (!n) return false;
  return PATRONES.some((p) => n.includes(p));
}

/**
 * Administrador principal de la empresa (marca `es_admin_principal`).
 * Al vender la app, cada empresa tiene uno: puede crear usuarios, sucursales y operar toda su cuenta.
 * Fallback por nombre solo cubre instalaciones legacy sin la columna.
 */
export function esAdminPrincipalSession(
  session: PosAmcSession | null | undefined,
  flags?: { es_admin_principal?: boolean | null; nombre?: string | null },
): boolean {
  if (!session || !esAdmin(session.rol)) return false;
  // Marca explícita de la empresa (al vender la app se asigna al admin de esa empresa).
  if (flags?.es_admin_principal === true || session.esAdminPrincipal === true) {
    return true;
  }
  // Legado / dueño inicial: nombre del administrador principal de la cuenta.
  return nombreEsAdminPrincipal(flags?.nombre || session.nombre);
}

export async function requireAdminPrincipal(
  session: PosAmcSession | null,
): Promise<{ ok: true; session: PosAmcSession } | { ok: false; status: number; error: string }> {
  if (!session) {
    return { ok: false, status: 401, error: "Sesión requerida." };
  }
  if (!esAdmin(session.rol)) {
    return {
      ok: false,
      status: 403,
      error: "Solo el administrador principal puede realizar esta acción.",
    };
  }
  try {
    const sb = getSupabaseServer();
    const { data } = await sb
      .from("usuarios")
      .select("id, nombre, rol, es_admin_principal, activo")
      .eq("id", session.userId)
      .maybeSingle();
    if (!data || data.activo === false) {
      return { ok: false, status: 401, error: "Sesión inválida." };
    }
    if (
      !esAdminPrincipalSession(session, {
        es_admin_principal: data.es_admin_principal as boolean | null,
        nombre: String(data.nombre || ""),
      })
    ) {
      return {
        ok: false,
        status: 403,
        error: "Solo el administrador principal puede realizar esta acción.",
      };
    }
    return { ok: true, session };
  } catch {
    // Fallback por nombre si la columna no existe.
    if (nombreEsAdminPrincipal(session.nombre)) {
      return { ok: true, session };
    }
    return {
      ok: false,
      status: 403,
      error: "Solo el administrador principal puede realizar esta acción.",
    };
  }
}
