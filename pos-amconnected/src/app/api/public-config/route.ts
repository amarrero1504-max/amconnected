/** Anon key es pública por diseño (Supabase). Se sirve desde env del servidor, no del repo. */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.VITE_SUPABASE_URL?.trim() ||
    "";
  const anonKey =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
    "";
  return Response.json(
    { url, anonKey },
    { headers: { "cache-control": "private, max-age=60" } },
  );
}
