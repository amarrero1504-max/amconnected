import { getSupabaseServer } from "@/lib/supabase-server";
import { resolvePinServer } from "@/lib/resolve-pin";
import { getSession } from "@/lib/session";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  loginSourceKey,
  noteLoginFailure,
  publicUser,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Verificación de PIN en servidor. Siempre requiere sesión iniciada. */
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json(
        { ok: false, error: "Sesión requerida." },
        { status: 401 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
    };
    const pin = String(body.pin ?? "");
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

    const key = loginSourceKey(request);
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
    const { user, error } = await resolvePinServer(
      sb,
      pin,
      String(body.sucursalId ?? "MAIN"),
    );
    if (error || !user) {
      noteLoginFailure(key);
      return Response.json(
        { ok: false, error: error || "PIN incorrecto." },
        { status: 401 },
      );
    }
    clearLoginFailures(key);
    return Response.json({
      ok: true,
      user: publicUser(user as Record<string, unknown>),
    });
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
