import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function creds() {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    "";
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    "";
  return { url, key };
}

export function getSupabaseServer(): SupabaseClient {
  const { url, key } = creds();
  if (!url || !key) {
    throw new Error(
      "Faltan SUPABASE_URL y SUPABASE_ANON_KEY (o SERVICE_ROLE) en el servidor.",
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
