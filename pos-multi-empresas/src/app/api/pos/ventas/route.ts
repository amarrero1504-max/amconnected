import { listVentasTenant } from "@/lib/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ventas = await listVentasTenant(15);
    return Response.json(ventas, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch {
    return Response.json([], {
      status: 401,
      headers: { "cache-control": "private, no-store" },
    });
  }
}
