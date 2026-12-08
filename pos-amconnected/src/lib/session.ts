import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";
import { getSupabaseServer } from "@/lib/supabase-server";
import { isSessionRevoked, revokeSession } from "@/lib/rate-limit";

export type PosAmcSessionKind = "usuario" | "socio";

export type PosAmcSession = {
  userId: string;
  nombre: string;
  rol: string;
  sucursalId: string | null;
  esAdminPrincipal?: boolean;
  /** socio = login por PIN de clientes_maquinas; no revalidar contra usuarios. */
  kind?: PosAmcSessionKind;
  socioId?: string | null;
  jti: string;
  issuedAt: number;
};

const COOKIE = "pos_amc_session";
const TTL_SEC = 60 * 60 * 4; // 4h (más corto; se revalida rol/activo en cada request)

type G = typeof globalThis & { __posAmcSessionPassword?: string };

function password(): string {
  const fromEnv = process.env.SESSION_PASSWORD?.trim() ?? "";
  if (fromEnv.length >= 32) return fromEnv;
  const g = globalThis as G;
  g.__posAmcSessionPassword ??= randomBytes(32).toString("hex");
  return g.__posAmcSessionPassword;
}

export function esSesionSocio(
  session: PosAmcSession | null | undefined,
): boolean {
  if (!session) return false;
  if (session.kind === "socio") return true;
  return String(session.userId || "").startsWith("socio-");
}

export async function getSession(): Promise<PosAmcSession | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const data = await unsealData<PosAmcSession>(raw, { password: password() });
    if (!data?.userId || !data?.rol || !data?.jti) return null;
    if (isSessionRevoked(data.jti)) return null;
    return data;
  } catch {
    return null;
  }
}

/** Sesión + revalidación de activo/rol en Supabase (revoca si cambió). */
export async function getVerifiedSession(): Promise<PosAmcSession | null> {
  const session = await getSession();
  if (!session) return null;

  // Socio: nunca heredar rol/es_admin_principal de usuarios.usuario_id.
  if (esSesionSocio(session)) {
    try {
      const sb = getSupabaseServer();
      const socioId =
        String(session.socioId || "").trim() ||
        String(session.userId || "").replace(/^socio-/, "");
      if (!socioId) {
        await clearSession();
        return null;
      }
      const { data, error } = await sb
        .from("clientes_maquinas")
        .select("id, nombre, activo")
        .eq("id", socioId)
        .maybeSingle();
      if (error || !data || data.activo === false) {
        await clearSession();
        return null;
      }
      // Rol fijo Cliente; nunca elevar privilegios.
      const locked: PosAmcSession = {
        ...session,
        kind: "socio",
        socioId: String(data.id),
        userId: `socio-${data.id}`,
        nombre: String(data.nombre || session.nombre),
        rol: "Cliente",
        sucursalId: "MAIN",
        esAdminPrincipal: false,
      };
      if (
        locked.rol !== session.rol ||
        locked.userId !== session.userId ||
        Boolean(session.esAdminPrincipal) ||
        session.kind !== "socio"
      ) {
        await setSession(locked);
        return locked;
      }
      return locked;
    } catch {
      return {
        ...session,
        kind: "socio",
        rol: "Cliente",
        esAdminPrincipal: false,
      };
    }
  }

  try {
    const sb = getSupabaseServer();
    const { data, error } = await sb
      .from("usuarios")
      .select("id, nombre, rol, sucursal_id, activo, es_admin_principal")
      .eq("id", session.userId)
      .maybeSingle();
    if (error || !data || data.activo === false) {
      await clearSession();
      return null;
    }
    const rol = String(data.rol || "");
    const esAdminPrincipal = data.es_admin_principal === true;
    if (
      rol !== session.rol ||
      Boolean(session.esAdminPrincipal) !== Boolean(esAdminPrincipal)
    ) {
      const fresh: PosAmcSession = {
        ...session,
        kind: "usuario",
        nombre: String(data.nombre || session.nombre),
        rol,
        sucursalId: data.sucursal_id ? String(data.sucursal_id) : null,
        esAdminPrincipal,
      };
      await setSession(fresh);
      return fresh;
    }
    return { ...session, kind: "usuario", esAdminPrincipal };
  } catch {
    return session;
  }
}

export async function setSession(
  session: Omit<PosAmcSession, "jti" | "issuedAt"> &
    Partial<Pick<PosAmcSession, "jti" | "issuedAt">>,
): Promise<PosAmcSession> {
  const kind: PosAmcSessionKind =
    session.kind ||
    (String(session.userId || "").startsWith("socio-") ? "socio" : "usuario");
  const full: PosAmcSession = {
    userId: session.userId,
    nombre: session.nombre,
    rol: kind === "socio" ? "Cliente" : session.rol,
    sucursalId: session.sucursalId,
    esAdminPrincipal: kind === "socio" ? false : Boolean(session.esAdminPrincipal),
    kind,
    socioId: kind === "socio" ? session.socioId || null : null,
    jti: session.jti || randomUUID(),
    issuedAt: session.issuedAt || Date.now(),
  };
  const sealed = await sealData(full, {
    password: password(),
    ttl: TTL_SEC,
  });
  (await cookies()).set(COOKIE, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL_SEC,
  });
  return full;
}

export async function clearSession(): Promise<void> {
  const current = await getSession();
  if (current?.jti) revokeSession(current.jti, TTL_SEC * 1000);
  (await cookies()).set(COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export function esAdmin(rol: string | undefined | null): boolean {
  return String(rol || "").trim().toLowerCase() === "administrador";
}
