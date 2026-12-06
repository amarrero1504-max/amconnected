import "server-only";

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

function sessionPassword(): string {
  const fromEnv = process.env.SESSION_PASSWORD?.trim();
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  // Solo desarrollo local / preview sin secreto. En producción hay que fijar SESSION_PASSWORD.
  return "dev-only-pos-multi-empresas-session-key!!";
}

export async function getSession(): Promise<PosSession | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const data = await unsealData<PosSession>(raw, {
      password: sessionPassword(),
    });
    if (!data?.empresaId || !data?.usuarioId) return null;
    return data;
  } catch {
    return null;
  }
}

export async function setSession(session: PosSession): Promise<void> {
  const sealed = await sealData(session, { password: sessionPassword() });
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
