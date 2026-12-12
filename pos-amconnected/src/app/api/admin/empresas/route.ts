import { createEmpresa, listEmpresasAdmin } from "@/lib/empresas";
import { assertSetupAuthorized } from "@/lib/setup-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const setupSecret = url.searchParams.get("setupSecret") ?? "";
    await assertSetupAuthorized(setupSecret);
    const empresas = await listEmpresasAdmin();
    return Response.json(
      { ok: true as const, empresas },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error ? error.message : "No se pudo listar empresas",
      },
      { status: 401 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      setupSecret?: string;
      nombre?: string;
      slug?: string;
      planCodigo?: string;
      adminNombre?: string;
      adminPin?: string;
    } | null;

    await assertSetupAuthorized(body?.setupSecret ?? "");

    const created = await createEmpresa({
      nombre: body?.nombre ?? "",
      slug: body?.slug,
      planCodigo: body?.planCodigo ?? "",
      adminNombre: body?.adminNombre,
      adminPin: body?.adminPin?.trim() || undefined,
    });

    return Response.json(
      {
        ok: true as const,
        empresa: {
          id: created.empresaId,
          slug: created.slug,
          nombre: created.nombre,
          sucursalCodigo: created.sucursalCodigo,
          planCodigo: created.planCodigo,
          estado: created.estado,
          venceEn: created.venceEn,
        },
        admin: {
          nombre: created.adminNombre,
          pin: created.adminPin,
        },
      },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error:
          error instanceof Error ? error.message : "No se pudo crear la empresa",
      },
      { status: 400 },
    );
  }
}
