import { loadBootstrap } from "@/lib/bootstrap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const empresaSlug = url.searchParams.get("empresa")?.trim() || null;
  const payload = await loadBootstrap(empresaSlug);
  return Response.json(payload, {
    status: 200,
    headers: { "cache-control": "private, no-store" },
  });
}
