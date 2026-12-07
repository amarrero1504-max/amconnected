import { ensureDemoSeed, ensureSchema, readDemoPins, sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import { setupAvailable } from "@/lib/setup-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type TiendaBootstrap = {
  id: string;
  codigo: string;
  nombre: string;
  empresaSlug: string;
  empresaNombre: string;
};

export async function GET() {
  try {
    try {
      await ensureSchema();
    } catch {
      // listado tolera fallos
    }

    const session = await getSession();

    let tiendas: TiendaBootstrap[] = [];
    try {
      await ensureDemoSeed();
      // Preferir tiendas con suscripción vigente; si la tabla aún no existe, listar igual.
      let rows: {
        id: string;
        codigo: string;
        nombre: string;
        empresa_slug: string;
        empresa_nombre: string;
      }[] = [];
      try {
        rows = await sql(
          `select s.id, s.codigo, s.nombre, e.slug as empresa_slug, e.nombre as empresa_nombre
           from sucursales s
           join empresas e on e.id = s.empresa_id
           join suscripciones sub on sub.empresa_id = e.id
           where s.activa = true
             and e.activa = true
             and sub.estado in ('trial', 'activa')
             and sub.vence_en > now()
           order by e.nombre, s.nombre`,
        );
      } catch {
        rows = await sql(
          `select s.id, s.codigo, s.nombre, e.slug as empresa_slug, e.nombre as empresa_nombre
           from sucursales s
           join empresas e on e.id = s.empresa_id
           where s.activa = true and e.activa = true
           order by e.nombre, s.nombre`,
        );
      }
      tiendas = rows.map((r) => ({
        id: String(r.id),
        codigo: r.codigo,
        nombre: r.nombre,
        empresaSlug: r.empresa_slug,
        empresaNombre: r.empresa_nombre,
      }));
    } catch {
      tiendas = [];
    }

    let demoHints: { norte?: string; sur?: string } | null = null;
    try {
      await ensureDemoSeed();
      demoHints = readDemoPins();
    } catch {
      demoHints = null;
    }

    const availability = setupAvailable();
    const insecure =
      process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() === "1";

    return Response.json(
      {
        ok: true as const,
        signedIn: Boolean(session),
        tiendas,
        /** Compat con pantallas viejas. */
        empresas: tiendas.map((t) => ({
          slug: t.empresaSlug,
          nombre: t.empresaNombre,
        })),
        demoHints,
        setup: {
          needsSecret: !insecure,
          available: availability.ok,
          reason: availability.ok ? undefined : availability.reason,
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false as const,
        signedIn: false,
        tiendas: [],
        empresas: [],
        demoHints: null,
        setup: {
          needsSecret: true,
          available: false,
          reason:
            error instanceof Error
              ? error.message
              : "No se pudo cargar el estado. Recarga en unos segundos.",
        },
      },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  }
}
