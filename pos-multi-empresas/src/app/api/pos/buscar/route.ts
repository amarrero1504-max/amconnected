import { findProductoPorCodigo } from "@/lib/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const codigo = new URL(request.url).searchParams.get("codigo") ?? "";
    const product = await findProductoPorCodigo(codigo);
    return Response.json(product, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch {
    return Response.json(null, {
      status: 401,
      headers: { "cache-control": "private, no-store" },
    });
  }
}
