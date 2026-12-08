import { getSupabaseServer } from "@/lib/supabase-server";
import { resolvePinServer } from "@/lib/resolve-pin";
import { esAdmin, getVerifiedSession } from "@/lib/session";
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

/**
 * Verifica un PIN con sesión vigente.
 * - Con expectedUserId: solo confirma si el PIN es de ESA persona (cajero/propia).
 * - Sin expectedUserId: solo administradores (autorizaciones).
 * Nunca devuelve el registro completo ni permite opt-out de sesión.
 */
export async function POST(request: Request) {
  try {
    const session = await getVerifiedSession();
    if (!session) {
      return Response.json(
        { ok: false, error: "Sesión requerida." },
        { status: 401 },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
      expectedUserId?: string;
    };
    const pin = String(body.pin ?? "");
    const expectedUserId = String(body.expectedUserId ?? "").trim();
    const sucursalId = String(
      body.sucursalId ?? session.sucursalId ?? "MAIN",
    );

    if (!expectedUserId && !esAdmin(session.rol)) {
      return Response.json(
        { ok: false, error: "Solo un administrador puede consultar PINs." },
        { status: 403 },
      );
    }
    if (
      expectedUserId &&
      expectedUserId !== session.userId &&
      !esAdmin(session.rol)
    ) {
      return Response.json(
        { ok: false, error: "No autorizado." },
        { status: 403 },
      );
    }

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
    const { user, error } = await resolvePinServer(sb, pin, sucursalId);
    if (error || !user) {
      noteLoginFailure(key);
      return Response.json(
        { ok: false, error: error || "PIN incorrecto." },
        { status: 401 },
      );
    }

    if (expectedUserId && String(user.id) !== expectedUserId) {
      noteLoginFailure(key);
      return Response.json(
        { ok: false, error: "PIN incorrecto." },
        { status: 401 },
      );
    }

    clearLoginFailures(key);
    return Response.json({
      ok: true,
      user: minimalUser(user as Record<string, unknown>),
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
