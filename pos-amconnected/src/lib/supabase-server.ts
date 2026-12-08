import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function cleanSecret(value: string | undefined | null): string {
  // Quita comillas/espacios/saltos que a veces se pegan al guardar el secreto.
  return String(value || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/\s+/g, "");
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
  if (!service && anonFallback) {
    console.warn(
      "[pos-amconnected] SUPABASE_SERVICE_ROLE_KEY ausente; usando anon solo en desarrollo. Tras fix_rls_lockdown_*.sql las APIs fallarán sin service role.",
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
