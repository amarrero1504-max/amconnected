import { assertSetupAuthorized } from "@/lib/setup-auth";
import { listPlanes } from "@/lib/suscripciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const setupSecret = url.searchParams.get("setupSecret") ?? "";
    await assertSetupAuthorized(setupSecret);
    const planes = await listPlanes();
    return Response.json(
      {
        ok: true as const,
        planes: planes.map((p) => ({
          id: String(p.id),
          codigo: String(p.codigo),
          nombre: String(p.nombre),
          maxSucursales: Number(p.max_sucursales),
          maxUsuarios: Number(p.max_usuarios),
          precioCentavosMes: Number(p.precio_centavos_mes),
          diasPrueba: Number(p.dias_prueba),
        })),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        error: error instanceof Error ? error.message : "No se pudo listar planes",
      },
      { status: 401 },
    );
  }
}
