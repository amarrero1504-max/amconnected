import { getSupabaseServer } from "@/lib/supabase-server";
import { resolvePinServer } from "@/lib/resolve-pin";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Verificación de PIN en servidor (autorizaciones / cargos). Requiere sesión o se usa solo para login auxiliar. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
      requireSession?: boolean;
    };
    if (body.requireSession !== false) {
      const session = await getSession();
      if (!session) {
        return Response.json(
          { ok: false, error: "Sesión requerida." },
          { status: 401 },
        );
      }
    }
    const sb = getSupabaseServer();
    const { user, error } = await resolvePinServer(
      sb,
      String(body.pin ?? ""),
      String(body.sucursalId ?? "MAIN"),
    );
    if (error || !user) {
      return Response.json(
        { ok: false, error: error || "PIN incorrecto." },
        { status: 401 },
      );
    }
    return Response.json({ ok: true, user });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Error al resolver PIN.",
      },
      { status: 500 },
    );
  }
}
