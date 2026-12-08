import "server-only";
import type { PosAmcSession } from "@/lib/session";
import { getSupabaseServer } from "@/lib/supabase-server";
import { esAdmin, esSesionCt, esSesionSocio } from "@/lib/session";

/**
 * Administrador principal de la empresa: solo la marca `es_admin_principal`.
 * No hay privilegios por coincidencia de nombre.
 */
export function esAdminPrincipalSession(
  session: PosAmcSession | null | undefined,
  flags?: { es_admin_principal?: boolean | null },
): boolean {
  if (
    !session ||
    esSesionSocio(session) ||
    esSesionCt(session) ||
    !esAdmin(session.rol)
  ) {
    return false;
  }
  return flags?.es_admin_principal === true || session.esAdminPrincipal === true;
}

export async function requireAdminPrincipal(
  session: PosAmcSession | null,
): Promise<{ ok: true; session: PosAmcSession } | { ok: false; status: number; error: string }> {
  if (!session) {
    return { ok: false, status: 401, error: "Sesión requerida." };
  }
  if (esSesionSocio(session) || esSesionCt(session)) {
    return {
      ok: false,
      status: 403,
      error: "Solo el administrador principal puede realizar esta acción.",
    };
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
    // Sin columna / error de lectura: no conceder por nombre.
    return {
      ok: false,
      status: 403,
      error: "Solo el administrador principal puede realizar esta acción.",
    };
  }
}
