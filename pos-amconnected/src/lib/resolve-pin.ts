import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  hashPin,
  isHashedPinValue,
  pinsMatch,
} from "@/lib/rate-limit";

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

async function maybeUpgradePinHash(
  sb: SupabaseClient,
  user: UserRow,
  plainPin: string,
): Promise<void> {
  if (!user?.id || isHashedPinValue(user.pin)) return;
  // Migra PIN en claro → hash en cuanto coincide (best-effort).
  try {
    await sb
      .from("usuarios")
      .update({ pin: hashPin(plainPin) })
      .eq("id", user.id);
  } catch {
    /* ignore */
  }
}

function stripPin(user: UserRow): Omit<UserRow, "pin"> {
  const { pin: _drop, ...safe } = user;
  return safe;
}

/**
 * Resuelve PIN sin .eq('pin', plaintext).
 * 1) Busca por hash (PIN ya migrado).
 * 2) Carga candidatos de la sucursal / admins y compara en memoria; migra a hash.
 * Incluye administrador principal (dueño): puede iniciar sesión con su PIN.
 */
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
  const hashed = hashPin(p);

  // 1) Lookup por hash (almacenamiento hasheado). Incluye administrador principal.
  {
    const { data, error } = await sb
      .from("usuarios")
      .select("*")
      .eq("pin", hashed)
      .limit(20);
    if (!error) {
      const list = ((data || []) as UserRow[]).filter((u) => u && activo(u));
      const principales = list.filter((u) => u.es_admin_principal === true);
      if (principales.length) {
        const chosen =
          principales.find((u) => u.sucursal_id === suc) ||
          principales.find((u) => u.sucursal_id === "MAIN") ||
          principales[0];
        return { user: stripPin(chosen), error: null };
      }
      const admins = list.filter((u) => adminSinAnclaje(u.rol));
      if (admins.length) {
        const chosen =
          admins.find((u) => u.sucursal_id === suc) ||
          admins.find((u) => u.sucursal_id === "MAIN") ||
          admins[0];
        return { user: stripPin(chosen), error: null };
      }
      const enTienda = list.find((u) => u.sucursal_id === suc);
      if (enTienda) return { user: stripPin(enTienda), error: null };
      if (list.length === 1) return { user: stripPin(list[0]), error: null };
    }
  }

  // 2) Legacy: candidatos por sucursal + admins (incl. principal); comparar en memoria.
  const candidates: UserRow[] = [];
  const { data: enSuc } = await sb
    .from("usuarios")
    .select("*")
    .eq("sucursal_id", suc)
    .limit(300);
  for (const u of (enSuc || []) as UserRow[]) {
    if (u) candidates.push(u);
  }
  const { data: adminsAll } = await sb
    .from("usuarios")
    .select("*")
    .eq("rol", "Administrador")
    .limit(100);
  for (const u of (adminsAll || []) as UserRow[]) {
    if (u && !candidates.some((c) => c.id === u.id)) {
      candidates.push(u);
    }
  }
  const { data: principalesAll } = await sb
    .from("usuarios")
    .select("*")
    .eq("es_admin_principal", true)
    .limit(20);
  for (const u of (principalesAll || []) as UserRow[]) {
    if (u && !candidates.some((c) => c.id === u.id)) {
      candidates.push(u);
    }
  }

  const matches = candidates.filter((u) => pinsMatch(u.pin, p));
  if (!matches.length) {
    const baja = candidates.some(
      (u) => !activo(u) && pinsMatch(u.pin, p),
    );
    if (baja) {
      return {
        user: null,
        error:
          "Este usuario está dado de baja. Pide al administrador reactivarlo.",
      };
    }
    return { user: null, error: "PIN incorrecto." };
  }

  const activos = matches.filter(activo);
  if (!activos.length) {
    return {
      user: null,
      error:
        "Este usuario está dado de baja. Pide al administrador reactivarlo.",
    };
  }

  const principales = activos.filter((u) => u.es_admin_principal === true);
  const admins = activos.filter((u) => adminSinAnclaje(u.rol));
  const chosen =
    principales.find((u) => u.sucursal_id === suc) ||
    principales.find((u) => u.sucursal_id === "MAIN") ||
    principales[0] ||
    admins.find((u) => u.sucursal_id === suc) ||
    admins.find((u) => u.sucursal_id === "MAIN") ||
    admins[0] ||
    activos.find((u) => u.sucursal_id === suc) ||
    activos[0];

  await maybeUpgradePinHash(sb, chosen, p);
  return { user: stripPin(chosen), error: null };
}
