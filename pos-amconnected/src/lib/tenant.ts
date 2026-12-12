import "server-only";

import { cookies } from "next/headers";
import { getEmpresaBySlug } from "@/lib/empresas";
import { assertSuscripcionVigente } from "@/lib/suscripciones";

export const EMPRESA_COOKIE = "pos_amc_empresa";
const TTL_SEC = 60 * 60 * 24 * 30;

export type TenantContext = {
  id: string;
  slug: string;
  nombre: string;
};

export async function getTenantCookieSlug(): Promise<string | null> {
  const raw = (await cookies()).get(EMPRESA_COOKIE)?.value;
  const slug = String(raw || "")
    .trim()
    .toLowerCase();
  return slug || null;
}

export async function setTenantCookie(slug: string): Promise<void> {
  const clean = String(slug || "")
    .trim()
    .toLowerCase();
  (await cookies()).set(EMPRESA_COOKIE, clean, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TTL_SEC,
  });
}

export async function clearTenantCookie(): Promise<void> {
  (await cookies()).set(EMPRESA_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function resolveTenantFromCookie(): Promise<TenantContext | null> {
  const slug = await getTenantCookieSlug();
  if (!slug) return null;
  const empresa = await getEmpresaBySlug(slug);
  if (!empresa) return null;
  return {
    id: empresa.id,
    slug: empresa.slug,
    nombre: empresa.nombre,
  };
}

/**
 * Si el usuario tiene empresa_id, exige suscripción vigente.
 * Usuarios legacy sin empresa_id siguen entrando (mono-empresa 3B).
 */
export async function assertUsuarioPuedeOperar(empresaId: string | null | undefined) {
  const id = String(empresaId || "").trim();
  if (!id) return null;
  return assertSuscripcionVigente(id);
}
