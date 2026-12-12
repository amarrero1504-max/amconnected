import { resetAdminPin } from "@/lib/empresas";
import { assertSetupAuthorized } from "@/lib/setup-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      setupSecret?: string;
      empresa?: string;
      empresaSlug?: string;
      pin?: string;
    } | null;

    await assertSetupAuthorized(body?.setupSecret ?? "");

    const slug = String(body?.empresaSlug || body?.empresa || "").trim();
    if (!slug) {
      return Response.json(
        { ok: false as const, error: "Falta empresa (slug)." },
        { status: 400 },
      );
    }

    const result = await resetAdminPin({
      empresaSlug: slug,
      pin: body?.pin,
    });

    return Response.json(
      {
        ok: true as const,
        empresa: result.empresa,
        admin: result.admin,
        cajero: result.admin,
        pin: result.pin,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo regenerar el PIN",
      },
      { status: 400 },
    );
  }
}
