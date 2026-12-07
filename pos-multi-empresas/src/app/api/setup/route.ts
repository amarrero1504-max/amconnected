import { assertSetupAuthorized } from "@/lib/setup-auth";
import { createDemoEmpresas } from "@/lib/setup-demo";
import { ensureSchema } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { setupSecret?: string };

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as Body;
    const setupSecret = String(body.setupSecret ?? "");

    await assertSetupAuthorized(setupSecret);
    await ensureSchema();
    const demo = await createDemoEmpresas();

    return Response.json(
      { ok: true as const, demo },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo crear la prueba";
    return Response.json(
      { ok: false as const, error: message },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }
}
