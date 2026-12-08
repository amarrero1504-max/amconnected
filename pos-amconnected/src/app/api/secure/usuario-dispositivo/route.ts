import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getVerifiedSession();
  if (!session) {
    return Response.json({ ok: false, error: "Sesión requerida." }, { status: 401 });
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      userId?: string;
      patch?: Record<string, unknown>;
    };
    const userId = String(body.userId || "").trim();
    const patch = body.patch && typeof body.patch === "object" ? body.patch : null;
    if (!userId || !patch) {
      return Response.json({ ok: false, error: "Datos incompletos." }, { status: 400 });
    }
    // Solo el propio usuario o un admin puede vincular dispositivo.
    const esPropio = session.userId === userId;
    const esAdmin =
      String(session.rol || "").trim().toLowerCase() === "administrador";
    if (!esPropio && !esAdmin) {
      return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
    }
    const allowed = [
      "dispositivo_id",
      "dispositivo_id_2",
      "dispositivo_vinculado_at",
    ];
    const clean: Record<string, unknown> = {};
    for (const k of allowed) {
      if (k in patch) clean[k] = patch[k];
    }
    if (!Object.keys(clean).length) {
      return Response.json({ ok: false, error: "Nada que actualizar." }, { status: 400 });
    }
    const sb = getSupabaseServer();
    const { error } = await sb.from("usuarios").update(clean).eq("id", userId);
    if (error) {
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Error al actualizar.",
      },
      { status: 500 },
    );
  }
}
