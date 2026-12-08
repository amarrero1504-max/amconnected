/** Anon key es pública por diseño (Supabase). Se sirve desde env del servidor, no del repo. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cleanSecret(value: string | undefined | null): string {
  // Solo whitespace exterior / wraps; no toca el JWT.
  return String(value || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/[\r\n\t]+/g, "");
}

export async function GET() {
  const url = (
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    ""
  ).replace(/\/+$/, "");
  const anonKey = cleanSecret(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
  );
  return Response.json(
    {
      url,
      anonKey,
      configured: Boolean(url && anonKey),
      // Pistas sin filtrar secretos (para diagnosticar Invalid API key).
      urlHost: (() => {
        try {
          return url ? new URL(url).host : "";
        } catch {
          return "";
        }
      })(),
      anonKeyLen: anonKey.length,
      anonLooksJwt: anonKey.startsWith("eyJ"),
    },
    { headers: { "cache-control": "private, max-age=60" } },
  );
}
