import { clearSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  await clearSession();
  return Response.json(
    { ok: true as const },
    { headers: { "cache-control": "no-store" } },
  );
}
