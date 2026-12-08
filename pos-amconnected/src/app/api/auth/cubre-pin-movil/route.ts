import { getSupabaseServer } from "@/lib/supabase-server";
import { setSession } from "@/lib/session";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  hashPin,
  isHashedPinValue,
  loginSourceKey,
  noteLoginFailure,
  pinsMatch,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Extras = Record<string, unknown> & {
  ct_pin_movil?: string | null;
  ct_pin_movil_hash?: string | null;
  ct_dispositivo_id?: string | null;
  ct_dispositivo_at?: string | null;
};

function extrasOf(emp: { extras?: unknown }): Extras {
  return emp?.extras && typeof emp.extras === "object"
    ? ({ ...(emp.extras as object) } as Extras)
    : {};
}

function nombreCt(emp: {
  nombre_completo?: string | null;
  nombre?: string | null;
  apellidos?: string | null;
}) {
  if (emp?.nombre_completo) return String(emp.nombre_completo).trim();
  return [emp?.nombre, emp?.apellidos].filter(Boolean).join(" ").trim();
}

function pinMatchesExtras(ex: Extras, pin: string): boolean {
  if (ex.ct_pin_movil_hash && pinsMatch(String(ex.ct_pin_movil_hash), pin)) {
    return true;
  }
  // Legacy plaintext in extras — compare in memory only.
  if (ex.ct_pin_movil && pinsMatch(String(ex.ct_pin_movil), pin)) {
    return true;
  }
  return false;
}

/**
 * Valida PIN móvil de CT en el servidor.
 * Nunca descarga todos los PINs al browser.
 */
export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      deviceId?: string;
      isMobile?: boolean;
    };
    const pin = String(body.pin || "").trim();
    const deviceId = String(body.deviceId || "").trim();
    const isMobile = body.isMobile !== false;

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
      .from("rh_empleados")
      .select(
        "id, nombre, apellidos, nombre_completo, telefono, extras, estado, tipo_empleado, sucursal_id",
      )
      .eq("tipo_empleado", "cubre_turno")
      .eq("estado", "activo")
      .limit(300);

    if (error) {
      noteLoginFailure(key);
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }

    const emp = (data || []).find((e) => pinMatchesExtras(extrasOf(e), pin));
    if (!emp) {
      noteLoginFailure(key);
      return Response.json({ ok: true, match: false });
    }

    if (!isMobile) {
      noteLoginFailure(key);
      return Response.json({
        ok: false,
        match: true,
        pinCt: true,
        soloMovil: true,
        error:
          "Ese PIN es el personal del CT y solo funciona en su celular (app o navegador móvil).",
      });
    }

    let ex = extrasOf(emp);
    // Migrar plaintext → hash en el primer match exitoso.
    if (!isHashedPinValue(ex.ct_pin_movil_hash) || ex.ct_pin_movil) {
      const next: Extras = {
        ...ex,
        ct_pin_movil_hash: hashPin(pin),
      };
      delete next.ct_pin_movil;
      await sb
        .from("rh_empleados")
        .update({ extras: next, updated_at: new Date().toISOString() })
        .eq("id", emp.id);
      ex = next;
      emp.extras = next;
    }

    const anclado = String(ex.ct_dispositivo_id || "").trim();
    if (anclado && deviceId && anclado !== deviceId) {
      noteLoginFailure(key);
      return Response.json({
        ok: false,
        match: true,
        pinCt: true,
        dispositivoAjeno: true,
        error:
          "Este PIN de CT ya está vinculado a otro celular. Pide en RH que liberen / regeneren tu PIN móvil.",
      });
    }

    if (!anclado && deviceId) {
      const next: Extras = {
        ...ex,
        ct_dispositivo_id: deviceId,
        ct_dispositivo_at: new Date().toISOString(),
      };
      const { error: upErr } = await sb
        .from("rh_empleados")
        .update({ extras: next, updated_at: new Date().toISOString() })
        .eq("id", emp.id);
      if (upErr) {
        noteLoginFailure(key);
        return Response.json({ ok: false, error: upErr.message }, { status: 500 });
      }
      emp.extras = next;
      ex = next;
    }

    clearLoginFailures(key);
    const usuario = {
      id: `ct-${emp.id}`,
      rh_id: emp.id,
      nombre: nombreCt(emp) || "Cubre turno",
      telefono: String(emp.telefono || "").replace(/\D/g, ""),
      rol: "Cajero",
      sucursal_id: emp.sucursal_id || "MAIN",
      esCubreTurno: true,
      esCtMovil: true,
      ctRhId: emp.id,
      ctPinMovil: true,
      dispositivo_id: ex.ct_dispositivo_id || deviceId || null,
    };

    await setSession({
      userId: String(usuario.id),
      nombre: String(usuario.nombre),
      rol: "Cajero",
      sucursalId: String(usuario.sucursal_id || "MAIN"),
      esAdminPrincipal: false,
      kind: "ct",
      ctRhId: String(emp.id),
    });

    return Response.json({
      ok: true,
      match: true,
      usuario,
      empleado: {
        id: emp.id,
        nombre: nombreCt(emp),
        telefono: emp.telefono,
        sucursal_id: emp.sucursal_id,
        tipo_empleado: emp.tipo_empleado,
        estado: emp.estado,
        // Sin extras/PIN.
      },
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
