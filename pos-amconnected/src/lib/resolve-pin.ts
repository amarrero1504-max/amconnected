import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  hashPin,
  hashPinCandidates,
  pinsMatch,
} from "@/lib/rate-limit";

function dbAccessError(error: { code?: string; message?: string } | null | undefined): string | null {
  if (!error) return null;
  const msg = String(error.message || "");
  const low = msg.toLowerCase();
  if (low.includes("invalid api key") || low.includes("invalid jwt")) {
    return (
      "La clave de Supabase del servidor no es válida. Revisa SUPABASE_URL y " +
      "SUPABASE_SERVICE_ROLE_KEY (debe ser la service_role del mismo proyecto)."
    );
  }
  if (
    error.code === "42501" ||
    low.includes("permission denied") ||
    low.includes("row-level security") ||
    low.includes("rls")
  ) {
    return "El servidor no puede leer usuarios (falta SUPABASE_SERVICE_ROLE_KEY o RLS mal aplicada).";
  }
  if (error.code === "42P01" || low.includes("does not exist") || low.includes("schema cache")) {
    return "Falta la tabla usuarios en Supabase.";
  }
  return null;
}

type UserRow = Record<string, unknown> & {
  id: string;
  nombre?: string;
  rol?: string;
  pin?: string;
  sucursal_id?: string | null;
  activo?: boolean | null;
  es_admin_principal?: boolean | null;
  empresa_id?: string | null;
};

export type ResolvePinOptions = {
  /** Si se indica, solo usuarios de esa empresa (o sin empresa_id legado). */
  empresaId?: string | null;
};

function matchesEmpresa(u: UserRow, empresaId: string | null | undefined) {
  const want = String(empresaId || "").trim();
  if (!want) return true;
  const got = u.empresa_id ? String(u.empresa_id) : "";
  // Exact match; no mezclar con usuarios de otra empresa.
  return got === want;
}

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
  if (!user?.id) return;
  const current = hashPin(plainPin);
  // Ya con el pepper actual: nada que hacer.
  if (String(user.pin || "") === current) return;
  // Migra plaintext o hash con pepper legacy → pepper actual (best-effort).
  try {
    await sb
      .from("usuarios")
      .update({ pin: current })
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
  options: ResolvePinOptions = {},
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
  const empresaId = options.empresaId ? String(options.empresaId) : null;
  const hashCandidates = hashPinCandidates(p);

  // 1) Lookup por hash (pepper actual + legacy). Incluye administrador principal.
  {
    const { data, error } = await sb
      .from("usuarios")
      .select("*")
      .in("pin", hashCandidates)
      .limit(40);
    const accessErr = dbAccessError(error);
    if (accessErr) return { user: null, error: accessErr };
    if (!error) {
      const list = ((data || []) as UserRow[]).filter(
        (u) => u && activo(u) && matchesEmpresa(u, empresaId),
      );
      const principales = list.filter((u) => u.es_admin_principal === true);
      if (principales.length) {
        const chosen =
          principales.find((u) => u.sucursal_id === suc) ||
          principales.find((u) => u.sucursal_id === "MAIN") ||
          principales[0];
        await maybeUpgradePinHash(sb, chosen, p);
        return { user: stripPin(chosen), error: null };
      }
      const admins = list.filter((u) => adminSinAnclaje(u.rol));
      if (admins.length) {
        const chosen =
          admins.find((u) => u.sucursal_id === suc) ||
          admins.find((u) => u.sucursal_id === "MAIN") ||
          admins[0];
        await maybeUpgradePinHash(sb, chosen, p);
        return { user: stripPin(chosen), error: null };
      }
      const enTienda = list.find((u) => u.sucursal_id === suc);
      if (enTienda) {
        await maybeUpgradePinHash(sb, enTienda, p);
        return { user: stripPin(enTienda), error: null };
      }
      if (list.length === 1) {
        await maybeUpgradePinHash(sb, list[0], p);
        return { user: stripPin(list[0]), error: null };
      }
    }
  }

  // 2) Legacy: candidatos por sucursal + admins (incl. principal); comparar en memoria.
  const candidates: UserRow[] = [];
  const { data: enSuc, error: eSuc } = await sb
    .from("usuarios")
    .select("*")
    .eq("sucursal_id", suc)
    .limit(300);
  {
    const accessErr = dbAccessError(eSuc);
    if (accessErr) return { user: null, error: accessErr };
  }
  for (const u of (enSuc || []) as UserRow[]) {
    if (u) candidates.push(u);
  }
  const { data: adminsAll, error: eAdm } = await sb
    .from("usuarios")
    .select("*")
    .eq("rol", "Administrador")
    .limit(100);
  {
    const accessErr = dbAccessError(eAdm);
    if (accessErr) return { user: null, error: accessErr };
  }
  for (const u of (adminsAll || []) as UserRow[]) {
    if (u && !candidates.some((c) => c.id === u.id)) {
      candidates.push(u);
    }
  }
  const { data: principalesAll, error: ePrin } = await sb
    .from("usuarios")
    .select("*")
    .eq("es_admin_principal", true)
    .limit(20);
  {
    const accessErr = dbAccessError(ePrin);
    if (accessErr) return { user: null, error: accessErr };
  }
  for (const u of (principalesAll || []) as UserRow[]) {
    if (u && !candidates.some((c) => c.id === u.id)) {
      candidates.push(u);
    }
  }

  const scoped = candidates.filter((u) => matchesEmpresa(u, empresaId));
  const matches = scoped.filter((u) => pinsMatch(u.pin, p));
  if (!matches.length) {
    const baja = scoped.some(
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
