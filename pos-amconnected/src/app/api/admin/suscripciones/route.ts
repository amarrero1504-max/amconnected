import { assertSetupAuthorized } from "@/lib/setup-auth";
import { listSuscripciones, renovarSuscripcion } from "@/lib/suscripciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const setupSecret = url.searchParams.get("setupSecret") ?? "";
    await assertSetupAuthorized(setupSecret);
    const suscripciones = await listSuscripciones();
    return Response.json(
      { ok: true as const, suscripciones },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo listar suscripciones",
      },
      { status: 401 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      setupSecret?: string;
      empresaId?: string;
      planCodigo?: string;
      meses?: number;
    } | null;

    await assertSetupAuthorized(body?.setupSecret ?? "");

    if (!body?.empresaId?.trim()) {
      return Response.json(
        { ok: false as const, error: "Falta empresaId." },
        { status: 400 },
      );
    }

    const sub = await renovarSuscripcion({
      empresaId: body.empresaId.trim(),
      planCodigo: body.planCodigo,
      meses: body.meses,
    });

    return Response.json(
      { ok: true as const, suscripcion: sub },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo renovar la suscripción",
      },
      { status: 400 },
    );
  }
}
