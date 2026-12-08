import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";

export type PosAmcSession = {
  userId: string;
  nombre: string;
  rol: string;
  sucursalId: string | null;
};

const COOKIE = "pos_amc_session";

type G = typeof globalThis & { __posAmcSessionPassword?: string };

function password(): string {
  const fromEnv = process.env.SESSION_PASSWORD?.trim() ?? "";
  if (fromEnv.length >= 32) return fromEnv;
  const g = globalThis as G;
  g.__posAmcSessionPassword ??= randomBytes(32).toString("hex");
  return g.__posAmcSessionPassword;
}

export async function getSession(): Promise<PosAmcSession | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const data = await unsealData<PosAmcSession>(raw, { password: password() });
    if (!data?.userId || !data?.rol) return null;
    return data;
  } catch {
    return null;
  }
}

export async function setSession(session: PosAmcSession): Promise<void> {
  const sealed = await sealData(session, {
    password: password(),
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

export function esAdmin(rol: string | undefined | null): boolean {
  return String(rol || "").trim().toLowerCase() === "administrador";
}
