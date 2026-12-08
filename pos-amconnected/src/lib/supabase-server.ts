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
  const { url, key, service } = creds();
  if (!url || !key) {
    throw new Error(
      "Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o ANON) en el servidor.",
    );
  }
  // Con RLS activo la anon key no alcanza: el host necesita service role.
  if (!service && process.env.NODE_ENV === "production") {
    console.warn(
      "[pos-amconnected] SUPABASE_SERVICE_ROLE_KEY ausente; tras aplicar fix_rls_lockdown_sensitive.sql las APIs fallarán con la anon key.",
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
