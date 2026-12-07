import { listProductosTenant } from "@/lib/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const products = await listProductosTenant();
    return Response.json(products, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch {
    return Response.json([], {
      status: 401,
      headers: { "cache-control": "private, no-store" },
    });
  }
}
