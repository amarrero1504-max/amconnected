import { cobrarVenta, type CartLine } from "@/lib/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      lines?: CartLine[];
    };
    const result = await cobrarVenta(body.lines ?? []);
    return Response.json(
      { ok: true as const, ...result },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error: error instanceof Error ? error.message : "No se pudo cobrar",
      },
      { status: 400, headers: { "cache-control": "private, no-store" } },
    );
  }
}
