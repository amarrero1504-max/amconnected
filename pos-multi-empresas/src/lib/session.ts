import "server-only";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";

export type PosSession = {
  empresaId: string;
  empresaNombre: string;
  usuarioId: string;
  usuarioNombre: string;
  sucursalId: string;
  sucursalNombre: string;
  rol: "cajero" | "admin";
};

const COOKIE = "pos_empresa_session";
/** Acepta cualquier UUID hex 8-4-4-4-12 (Postgres no exige RFC variant/version). */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type GlobalSession = typeof globalThis & { __posSessionPassword?: string };

function sessionPassword(): string {
  const fromEnv = process.env.SESSION_PASSWORD?.trim() ?? "";
  if (fromEnv.length >= 32) return fromEnv;

  // Con base de datos publicada hay que fijar SESSION_PASSWORD (secreto de la app).
  if (process.env.DATABASE_URL?.trim()) {
    throw new Error(
      "SESSION_PASSWORD debe tener al menos 32 caracteres cuando hay DATABASE_URL.",
    );
  }

  // Local sin secreto: una clave por proceso en globalThis (Turbopack puede
  // duplicar el módulo entre /api/login y /caja; un let de módulo no basta).
  const g = globalThis as GlobalSession;
  g.__posSessionPassword ??= randomBytes(32).toString("hex");
  return g.__posSessionPassword;
}

function isSessionShape(data: unknown): data is PosSession {
  if (!data || typeof data !== "object") return false;
  const s = data as PosSession;
  return (
    UUID_RE.test(s.empresaId) &&
    UUID_RE.test(s.usuarioId) &&
    UUID_RE.test(s.sucursalId) &&
    typeof s.empresaNombre === "string" &&
    typeof s.usuarioNombre === "string" &&
    typeof s.sucursalNombre === "string" &&
    (s.rol === "cajero" || s.rol === "admin")
  );
}

export async function getSession(): Promise<PosSession | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const data = await unsealData<PosSession>(raw, {
      password: sessionPassword(),
    });
    if (!isSessionShape(data)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function setSession(session: PosSession): Promise<void> {
  if (!isSessionShape(session)) {
    throw new Error("Sesión inválida");
  }
  const sealed = await sealData(session, {
    password: sessionPassword(),
    ttl: 60 * 60 * 12,
  });
  (await cookies()).set(COOKIE, sealed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).set(COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

