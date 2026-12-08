import { resetEmpresaPin } from "@/lib/reset-pin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      empresa?: string;
      setupSecret?: string;
      pin?: string;
    };
    const result = await resetEmpresaPin({
      empresaSlug: String(body.empresa ?? ""),
      setupSecret: String(body.setupSecret ?? ""),
      // Por defecto deja el admin en 3622 (PIN del dueño).
      pin: body.pin ? String(body.pin) : "3622",
      preferAdmin: true,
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
