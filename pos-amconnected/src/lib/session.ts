import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";
import { getSupabaseServer } from "@/lib/supabase-server";
import { isSessionRevoked, revokeSession } from "@/lib/rate-limit";

export type PosAmcSessionKind = "usuario" | "socio" | "ct" | "ct_temp";

export type PosAmcSession = {
  userId: string;
  nombre: string;
  rol: string;
  sucursalId: string | null;
  esAdminPrincipal?: boolean;
  /** Multiempresa (control plane). Null = usuario legado mono-empresa. */
  empresaId?: string | null;
  empresaSlug?: string | null;
  empresaNombre?: string | null;
  /** socio / ct / ct_temp: no revalidar contra usuarios ni elevar privilegios. */
  kind?: PosAmcSessionKind;
  socioId?: string | null;
  ctRhId?: string | null;
  jti: string;
  issuedAt: number;
};

const COOKIE = "pos_amc_session";
const TTL_SEC = 60 * 60 * 4;

type G = typeof globalThis & { __posAmcSessionPassword?: string };

function password(): string {
  const fromEnv = process.env.SESSION_PASSWORD?.trim() ?? "";
  if (fromEnv.length >= 32) return fromEnv;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_PASSWORD (≥32 caracteres) es obligatorio en producción. Sin él las sesiones se invalidan al reiniciar el proceso.",
    );
  }
  const g = globalThis as G;
  if (!g.__posAmcSessionPassword) {
    g.__posAmcSessionPassword = randomBytes(32).toString("hex");
    console.warn(
      "[pos-amconnected] SESSION_PASSWORD ausente o corto; usando secreto efímero de desarrollo. Define uno ≥32 en .env.",
    );
  }
  return g.__posAmcSessionPassword;
}

export function esSesionSocio(
  session: PosAmcSession | null | undefined,
): boolean {
  if (!session) return false;
  if (session.kind === "socio") return true;
  return String(session.userId || "").startsWith("socio-");
}

export function esSesionCt(
  session: PosAmcSession | null | undefined,
): boolean {
  if (!session) return false;
  if (session.kind === "ct" || session.kind === "ct_temp") return true;
  const id = String(session.userId || "");
  return id.startsWith("ct-") || id.startsWith("ct-temp-") || id.startsWith("ct-sol-");
}

function inferKind(
  session: Omit<PosAmcSession, "jti" | "issuedAt"> &
    Partial<Pick<PosAmcSession, "jti" | "issuedAt">>,
): PosAmcSessionKind {
  if (session.kind) return session.kind;
  const id = String(session.userId || "");
  if (id.startsWith("socio-")) return "socio";
  if (id.startsWith("ct-temp-") || id.startsWith("ct-sol-")) return "ct_temp";
  if (id.startsWith("ct-")) return "ct";
  return "usuario";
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

/** Sesión + revalidación (sin elevar privilegios de socio/CT). */
export async function getVerifiedSession(): Promise<PosAmcSession | null> {
  const session = await getSession();
  if (!session) return null;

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
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (
          error.code === "42P01" ||
          msg.includes("clientes_maquinas") ||
          msg.includes("schema cache")
        ) {
          await clearSession();
          return null;
        }
        await clearSession();
        return null;
      }
      if (!data || data.activo === false) {
        await clearSession();
        return null;
      }
      const locked: PosAmcSession = {
        ...session,
        kind: "socio",
        socioId: String(data.id),
        userId: `socio-${data.id}`,
        nombre: String(data.nombre || session.nombre),
        rol: "Cliente",
        sucursalId: "MAIN",
        esAdminPrincipal: false,
        empresaId: session.empresaId || null,
        empresaSlug: session.empresaSlug || null,
        empresaNombre: session.empresaNombre || null,
        ctRhId: null,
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

  if (esSesionCt(session)) {
    const kind: PosAmcSessionKind =
      session.kind === "ct_temp" ||
      String(session.userId || "").startsWith("ct-temp-") ||
      String(session.userId || "").startsWith("ct-sol-")
        ? "ct_temp"
        : "ct";
    const locked: PosAmcSession = {
      ...session,
      kind,
      rol: "Cajero",
      esAdminPrincipal: false,
      socioId: null,
      empresaId: session.empresaId || null,
      empresaSlug: session.empresaSlug || null,
      empresaNombre: session.empresaNombre || null,
      ctRhId: session.ctRhId || null,
    };
    if (
      locked.rol !== session.rol ||
      Boolean(session.esAdminPrincipal) ||
      session.kind !== kind
    ) {
      await setSession(locked);
      return locked;
    }
    return locked;
  }

  try {
    const sb = getSupabaseServer();
    const { data, error } = await sb
      .from("usuarios")
      .select(
        "id, nombre, rol, sucursal_id, activo, es_admin_principal, empresa_id",
      )
      .eq("id", session.userId)
      .maybeSingle();
    if (error || !data || data.activo === false) {
      // Si falta columna empresa_id, reintenta sin ella (legado).
      const msg = String(error?.message || "").toLowerCase();
      if (
        error &&
        (msg.includes("empresa_id") || msg.includes("schema cache"))
      ) {
        const retry = await sb
          .from("usuarios")
          .select("id, nombre, rol, sucursal_id, activo, es_admin_principal")
          .eq("id", session.userId)
          .maybeSingle();
        if (retry.error || !retry.data || retry.data.activo === false) {
          await clearSession();
          return null;
        }
        const rol = String(retry.data.rol || "");
        const esAdminPrincipal = retry.data.es_admin_principal === true;
        return {
          ...session,
          kind: "usuario",
          nombre: String(retry.data.nombre || session.nombre),
          rol,
          sucursalId: retry.data.sucursal_id
            ? String(retry.data.sucursal_id)
            : null,
          esAdminPrincipal,
          empresaId: null,
          empresaSlug: null,
          empresaNombre: null,
        };
      }
      await clearSession();
      return null;
    }
    const rol = String(data.rol || "");
    const esAdminPrincipal = data.es_admin_principal === true;
    const empresaId = data.empresa_id ? String(data.empresa_id) : null;
    if (
      rol !== session.rol ||
      Boolean(session.esAdminPrincipal) !== Boolean(esAdminPrincipal) ||
      (empresaId || null) !== (session.empresaId || null)
    ) {
      const fresh: PosAmcSession = {
        ...session,
        kind: "usuario",
        nombre: String(data.nombre || session.nombre),
        rol,
        sucursalId: data.sucursal_id ? String(data.sucursal_id) : null,
        esAdminPrincipal,
        empresaId,
        empresaSlug: session.empresaSlug || null,
        empresaNombre: session.empresaNombre || null,
        socioId: null,
        ctRhId: null,
      };
      await setSession(fresh);
      return fresh;
    }
    return {
      ...session,
      kind: "usuario",
      esAdminPrincipal,
      empresaId,
    };
  } catch {
    return session;
  }
}

export async function setSession(
  session: Omit<PosAmcSession, "jti" | "issuedAt"> &
    Partial<Pick<PosAmcSession, "jti" | "issuedAt">>,
): Promise<PosAmcSession> {
  const kind = inferKind(session);
  const full: PosAmcSession = {
    userId: session.userId,
    nombre: session.nombre,
    rol:
      kind === "socio"
        ? "Cliente"
        : kind === "ct" || kind === "ct_temp"
          ? "Cajero"
          : session.rol,
    sucursalId: session.sucursalId,
    esAdminPrincipal:
      kind === "usuario" ? Boolean(session.esAdminPrincipal) : false,
    empresaId: session.empresaId || null,
    empresaSlug: session.empresaSlug || null,
    empresaNombre: session.empresaNombre || null,
    kind,
    socioId: kind === "socio" ? session.socioId || null : null,
    ctRhId:
      kind === "ct" || kind === "ct_temp" ? session.ctRhId || null : null,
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
