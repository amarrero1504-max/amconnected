import { getSupabaseServer } from "@/lib/supabase-server";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  hashPin,
  loginSourceKey,
  noteLoginFailure,
  pinsMatch,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function nombreComparable(valor: unknown) {
  return String(valor || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

/**
 * Valida PIN de repartidor en servidor (no descarga todos los pins al browser).
 */
export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as { pin?: string };
    const pin = String(body.pin || "").trim();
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
    const { data, error } = await sb
      .from("repartidores")
      .select("id, nombre, pin, activo")
      .limit(200);
    if (error) {
      noteLoginFailure(key);
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    const hashed = hashPin(pin);
    const hits = (data || []).filter(
      (r) =>
        r &&
        r.activo !== false &&
        (String(r.pin ?? "").trim() === hashed || pinsMatch(String(r.pin ?? ""), pin)),
    );
    if (!hits.length) {
      noteLoginFailure(key);
      return Response.json({ ok: true, user: null });
    }
    if (hits.length > 1) {
      noteLoginFailure(key);
      return Response.json(
        {
          ok: false,
          error: "Ese PIN de recolector está repetido en Panel RT. Deja uno solo.",
        },
        { status: 409 },
      );
    }
    const rep = hits[0];
    const nombre = nombreComparable(rep.nombre);
    const { data: usuarios } = await sb
      .from("usuarios")
      .select("id, nombre, rol, sucursal_id, activo, es_admin_principal")
      .eq("rol", "Repartidor")
      .limit(50);
    const ligado = (usuarios || []).find(
      (u) =>
        u.activo !== false &&
        u.es_admin_principal !== true &&
        nombreComparable(u.nombre) === nombre,
    );
    clearLoginFailures(key);
    if (ligado) {
      return Response.json({
        ok: true,
        user: ligado,
        recolectorId: rep.id,
      });
    }
    return Response.json({
      ok: true,
      user: {
        id: `rt:${rep.id}`,
        nombre: rep.nombre,
        rol: "Repartidor",
        sucursal_id: "MAIN",
        activo: true,
        repartidor_id: rep.id,
        es_recolector_rt: true,
      },
      recolectorId: rep.id,
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "No se pudo validar el PIN.",
      },
      { status: 500 },
    );
  }
}
