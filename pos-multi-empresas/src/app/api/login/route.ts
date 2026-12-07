import { performLogin, sourceFromHeaders } from "@/lib/login";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      sucursalId?: string;
      /** Compat: clientes viejos enviaban empresa slug. */
      empresa?: string;
      pin?: string;
    };
    const result = await performLogin({
      sucursalId: String(body.sucursalId ?? ""),
      pin: String(body.pin ?? ""),
      source: sourceFromHeaders(request.headers),
    });
    if (!result.ok) {
      return Response.json(result, {
        status: 401,
        headers: { "cache-control": "no-store" },
      });
    }
    return Response.json(
      { ok: true as const },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo iniciar sesión. Reintenta.",
      },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
