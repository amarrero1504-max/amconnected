import { getSupabaseServer } from "@/lib/supabase-server";
import { resolvePinServer } from "@/lib/resolve-pin";
import { setSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
    };
    const pin = String(body.pin ?? "");
    const sucursalId = String(body.sucursalId ?? "MAIN");
    const sb = getSupabaseServer();
    const { user, error } = await resolvePinServer(sb, pin, sucursalId);
    if (error || !user) {
      return Response.json(
        { ok: false, error: error || "PIN incorrecto." },
        { status: 401 },
      );
    }
    await setSession({
      userId: String(user.id),
      nombre: String(user.nombre || ""),
      rol: String(user.rol || ""),
      sucursalId: user.sucursal_id ? String(user.sucursal_id) : null,
    });
    return Response.json(
      { ok: true, user },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "No se pudo iniciar sesión.",
      },
      { status: 500 },
    );
  }
}
