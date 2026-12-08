import { getSupabaseServer } from "@/lib/supabase-server";
import { esAdmin, getVerifiedSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getVerifiedSession();
  if (!session || !esAdmin(session.rol)) {
    return Response.json(
      { ok: false, error: "Solo administradores pueden cambiar PIN cubre-turno." },
      { status: 403 },
    );
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      sucursalId?: string;
      pin?: string;
      action?: "upsert" | "delete";
    };
    const suc = String(body.sucursalId || "").trim();
    if (!suc) {
      return Response.json({ ok: false, error: "Sucursal requerida." }, { status: 400 });
    }
    const sb = getSupabaseServer();
    if (body.action === "delete") {
      const { error } = await sb
        .from("pos_pin_cubre_turno")
        .delete()
        .eq("sucursal_id", suc);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }
    const pin = String(body.pin ?? "").trim();
    const { error } = await sb.from("pos_pin_cubre_turno").upsert({
      sucursal_id: suc,
      pin,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Error al guardar.",
      },
      { status: 500 },
    );
  }
}
