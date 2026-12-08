import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function cleanSecret(value: string | undefined | null): string {
  // Quita comillas/espacios/saltos que a veces se pegan al guardar el secreto.
  // No borra caracteres del JWT: solo whitespace exterior y wraps.
  return String(value || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/[\r\n\t]+/g, "");
}

type JwtHints = { role: string | null; ref: string | null };

/** Lee claims del JWT de Supabase sin verificar firma (solo diagnóstico). */
export function jwtHints(token: string): JwtHints {
  const parts = String(token || "").split(".");
  if (parts.length < 2) return { role: null, ref: null };
  try {
    // base64url → base64 estándar para Buffer.from(..., "base64")
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(b64, "base64").toString("utf8");
    const payload = JSON.parse(json) as { role?: string; ref?: string };
    return {
      role: payload.role ? String(payload.role) : null,
      ref: payload.ref ? String(payload.ref) : null,
    };
  } catch {
    return { role: null, ref: null };
  }
}

/** Solo el claim `role` (compat). */
export function jwtRoleHint(token: string): string | null {
  return jwtHints(token).role;
}

/** Project ref del host de SUPABASE_URL (xxx.supabase.co → xxx). */
export function supabaseUrlRef(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const m = host.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function creds() {
  const url = (
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    ""
  ).replace(/\/+$/, "");
  // Privileged host access must use the service role so RLS deny-anon holds.
  const service = cleanSecret(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonFallback = cleanSecret(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
  );
  const key = service || anonFallback;
  return { url, key, service, anonFallback };
}

export function getSupabaseServer(): SupabaseClient {
  const { url, key, service, anonFallback } = creds();
  if (!url || !key) {
    throw new Error(
      "Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o ANON) en el servidor.",
    );
  }
  // Con RLS deny-anon el host necesita service role; en producción no hay fallback.
  if (!service && process.env.NODE_ENV === "production") {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY es obligatorio en producción (las tablas sensibles tienen RLS deny-anon).",
    );
  }
  if (service) {
    const hints = jwtHints(service);
    if (hints.role && hints.role !== "service_role") {
      throw new Error(
        `SUPABASE_SERVICE_ROLE_KEY no es service_role (el JWT dice role="${hints.role}"). ` +
          "En Supabase → Settings → API copia la clave service_role, no la anon.",
      );
    }
    const urlRef = supabaseUrlRef(url);
    if (urlRef && hints.ref && hints.ref !== urlRef) {
      throw new Error(
        `SUPABASE_SERVICE_ROLE_KEY es de otro proyecto (JWT ref="${hints.ref}", URL="${urlRef}"). ` +
          "Copia URL + keys del mismo proyecto en Supabase → Settings → API.",
      );
    }
  }
  if (!service && anonFallback) {
    console.warn(
      "[pos-amconnected] SUPABASE_SERVICE_ROLE_KEY ausente; usando anon solo en desarrollo. Tras fix_rls_lockdown_*.sql las APIs fallarán sin service role.",
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
