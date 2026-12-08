import { getSupabaseServer } from "@/lib/supabase-server";
import { resolvePinServer } from "@/lib/resolve-pin";
import { setSession } from "@/lib/session";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  loginSourceKey,
  minimalUser,
  noteLoginFailure,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
    };
    const pin = String(body.pin ?? "");
    const sucursalId = String(body.sucursalId ?? "MAIN");

    try {
      assertPinShape(pin);
    } catch (error) {
      return Response.json(
        {
          ok: false,
          error: error instanceof Error ? error.message : "PIN inválido.",
        },
        { status: 400 },
      );
    }

    try {
      claimLoginAttempt(key);
    } catch (error) {
      return Response.json(
        {
          ok: false,
          error: error instanceof Error ? error.message : "Demasiados intentos.",
        },
        { status: 429 },
      );
    }

    const sb = getSupabaseServer();
    const { user, error } = await resolvePinServer(sb, pin, sucursalId);
    if (error || !user) {
      noteLoginFailure(key);
      return Response.json(
        { ok: false, error: error || "PIN incorrecto." },
        { status: 401 },
      );
    }

    clearLoginFailures(key);
    const esAdminPrincipal =
      user.es_admin_principal === true ||
      /amr|andres|marrero/i.test(String(user.nombre || ""));
    await setSession({
      userId: String(user.id),
      nombre: String(user.nombre || ""),
      rol: String(user.rol || ""),
      sucursalId: user.sucursal_id ? String(user.sucursal_id) : null,
      esAdminPrincipal: Boolean(esAdminPrincipal),
    });
    return Response.json(
      {
        ok: true,
        user: {
          ...minimalUser(user as Record<string, unknown>),
          es_admin_principal: Boolean(esAdminPrincipal),
        },
      },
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
