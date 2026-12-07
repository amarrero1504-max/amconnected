import { ensureDemoSeed, ensureSchema, readDemoPins, sql } from "@/lib/db";
import { getSession } from "@/lib/session";
import { setupAvailable } from "@/lib/setup-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    try {
      await ensureSchema();
    } catch {
      // listado tolera fallos
    }

    const session = await getSession();

    let empresas: { slug: string; nombre: string }[] = [];
    try {
      await ensureDemoSeed();
      empresas = await sql<{ slug: string; nombre: string }>(
        `select slug, nombre from empresas where activa = true order by nombre`,
      );
    } catch {
      empresas = [];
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
        empresas,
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
