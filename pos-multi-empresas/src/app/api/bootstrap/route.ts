import { loadBootstrap } from "@/lib/bootstrap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await loadBootstrap();
  return Response.json(payload, {
    status: 200,
    headers: { "cache-control": "private, no-store" },
  });
}
