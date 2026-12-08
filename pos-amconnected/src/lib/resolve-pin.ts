import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

type UserRow = Record<string, unknown> & {
  id: string;
  nombre?: string;
  rol?: string;
  pin?: string;
  sucursal_id?: string | null;
  activo?: boolean | null;
  es_admin_principal?: boolean | null;
};

function activo(u: UserRow) {
  return u.activo !== false;
}

function adminSinAnclaje(rol: unknown) {
  return String(rol || "").trim() === "Administrador";
}

/** Resuelve PIN en el servidor. Nunca expone el hash/pin al cliente. */
export async function resolvePinServer(
  sb: SupabaseClient,
  pin: string,
  sucursalActiva: string,
): Promise<{ user: Omit<UserRow, "pin"> | null; error: string | null }> {
  const p = String(pin || "").trim();
  if (!p) return { user: null, error: "Escribe tu PIN." };
  if (!/^\d+$/.test(p) || p.length < 3 || p.length > 12) {
    return {
      user: null,
      error: "El PIN debe ser numérico (3 a 12 dígitos).",
    };
  }
  const suc = String(sucursalActiva || "").trim() || "MAIN";

  const { data: exactos, error: e1 } = await sb
    .from("usuarios")
    .select("*")
    .eq("pin", p)
    .eq("sucursal_id", suc)
    .limit(5);
  if (e1) return { user: null, error: e1.message };

  const exactList = ((exactos || []) as UserRow[]).filter(
    (u) => u && !u.es_admin_principal,
  );
  if (exactList.length) {
    const preferido = exactList.find(activo) || exactList[0];
    if (!activo(preferido)) {
      return {
        user: null,
        error: "Este usuario está dado de baja. Pide al administrador reactivarlo.",
      };
    }
    const { pin: _drop, ...safe } = preferido;
    return { user: safe, error: null };
  }

  const { data: todos, error: e2 } = await sb
    .from("usuarios")
    .select("*")
    .eq("pin", p)
    .limit(20);
  if (e2) return { user: null, error: e2.message };

  const list = ((todos || []) as UserRow[]).filter(
    (u) => activo(u) && !u.es_admin_principal,
  );
  if (!list.length) {
    const algunoBaja = ((todos || []) as UserRow[]).some((u) => !activo(u));
    if (algunoBaja) {
      return {
        user: null,
        error: "Este usuario está dado de baja. Pide al administrador reactivarlo.",
      };
    }
    return { user: null, error: "PIN incorrecto." };
  }

  const admins = list.filter((u) => adminSinAnclaje(u.rol));
  if (admins.length) {
    const enTienda = admins.find((u) => u.sucursal_id === suc);
    const main = admins.find((u) => u.sucursal_id === "MAIN");
    const chosen = enTienda || main || admins[0];
    const { pin: _d, ...safe } = chosen;
    return { user: safe, error: null };
  }

  const enTienda = list.find((u) => u.sucursal_id === suc);
  if (enTienda) {
    const { pin: _d, ...safe } = enTienda;
    return { user: safe, error: null };
  }

  return {
    user: null,
    error: `PIN no válido para la tienda ${suc}.`,
  };
}
