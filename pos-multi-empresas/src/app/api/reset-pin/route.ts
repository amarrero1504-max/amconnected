import { resetEmpresaPin } from "@/lib/reset-pin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      empresa?: string;
      setupSecret?: string;
    };
    const result = await resetEmpresaPin({
      empresaSlug: String(body.empresa ?? ""),
      setupSecret: String(body.setupSecret ?? ""),
    });
    return Response.json(
      { ok: true as const, ...result },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error ? error.message : "No se pudo resetear el PIN",
      },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
}
