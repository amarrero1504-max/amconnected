import { randomInt } from "node:crypto";
import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";
import { hashPin } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Extras = Record<string, unknown> & {
  ct_pin_movil?: string | null;
  ct_pin_movil_hash?: string | null;
  ct_dispositivo_id?: string | null;
  ct_dispositivo_at?: string | null;
};

function extrasOf(row: { extras?: unknown }): Extras {
  return row?.extras && typeof row.extras === "object"
    ? ({ ...(row.extras as object) } as Extras)
    : {};
}

function generatePin(): string {
  return String(randomInt(1000, 9999));
}

/**
 * Admin principal: generar / regenerar / liberar PIN móvil CT.
 * El PIN en claro solo se devuelve al generar/regenerar (una vez).
 */
export async function POST(request: Request) {
  const session = await getVerifiedSession();
  const gate = await requireAdminPrincipal(session);
  if (!gate.ok) {
    return Response.json({ ok: false, error: gate.error }, { status: gate.status });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      rhId?: string;
    };
    const action = String(body.action || "").trim();
    const rhId = String(body.rhId || "").trim();
    if (!rhId) {
      return Response.json({ ok: false, error: "CT inválido." }, { status: 400 });
    }

    const sb = getSupabaseServer();
    const { data: emp, error } = await sb
      .from("rh_empleados")
      .select("id, extras, tipo_empleado, estado")
      .eq("id", rhId)
      .maybeSingle();
    if (error) {
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    if (!emp) {
      return Response.json({ ok: false, error: "CT no encontrado." }, { status: 404 });
    }

    if (action === "status") {
      const ex = extrasOf(emp);
      const configurado = Boolean(
        ex.ct_pin_movil_hash || String(ex.ct_pin_movil || "").trim(),
      );
      return Response.json({
        ok: true,
        configurado,
        dispositivoAnclado: Boolean(ex.ct_dispositivo_id),
      });
    }

    if (action === "liberar") {
      const ex = extrasOf(emp);
      const next = { ...ex };
      delete next.ct_dispositivo_id;
      delete next.ct_dispositivo_at;
      const { error: upErr } = await sb
        .from("rh_empleados")
        .update({ extras: next, updated_at: new Date().toISOString() })
        .eq("id", rhId);
      if (upErr) {
        return Response.json({ ok: false, error: upErr.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }

    if (action === "ensure" || action === "regenerar") {
      const forzar = action === "regenerar";
      const ex = extrasOf(emp);
      const ya =
        Boolean(ex.ct_pin_movil_hash) || Boolean(String(ex.ct_pin_movil || "").trim());
      if (ya && !forzar) {
        return Response.json({
          ok: true,
          yaExiste: true,
          // No devolver PIN existente.
          pin: null,
          dispositivoAnclado: Boolean(ex.ct_dispositivo_id),
        });
      }

      const pin = generatePin();
      const next: Extras = {
        ...ex,
        ct_pin_movil_hash: hashPin(pin),
      };
      delete next.ct_pin_movil;
      if (forzar) {
        delete next.ct_dispositivo_id;
        delete next.ct_dispositivo_at;
      }

      const { error: upErr } = await sb
        .from("rh_empleados")
        .update({ extras: next, updated_at: new Date().toISOString() })
        .eq("id", rhId);
      if (upErr) {
        return Response.json({ ok: false, error: upErr.message }, { status: 500 });
      }

      return Response.json({
        ok: true,
        pin,
        regenerado: forzar,
        yaExiste: false,
      });
    }

    return Response.json(
      { ok: false, error: `Acción no soportada: ${action}` },
      { status: 400 },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Error PIN móvil CT.",
      },
      { status: 500 },
    );
  }
}
