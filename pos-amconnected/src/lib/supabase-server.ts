import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function creds() {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    "";
  // Privileged host access must use the service role so RLS deny-anon holds.
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const anonFallback =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    "";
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
