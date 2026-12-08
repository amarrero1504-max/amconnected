import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  loginSourceKey,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function pinLimpio(v: unknown) {
  return String(v || "").trim();
}

function normalizarSuc(s: unknown) {
  return String(s || "").trim().toUpperCase();
}

function mapaActivos(filas: Array<{ sucursal_id?: string; pin?: string; updated_at?: string }>) {
  const bestAt: Record<string, number> = {};
  const activo: Record<string, boolean> = {};
  for (const row of filas || []) {
    const suc = normalizarSuc(row?.sucursal_id);
    if (!suc) continue;
    const at = Date.parse(row?.updated_at || "") || 0;
    if (bestAt[suc] != null && at < bestAt[suc]) continue;
    bestAt[suc] = at;
    activo[suc] = Boolean(pinLimpio(row?.pin));
  }
  return activo;
}

function elegirFila(
  filas: Array<{ sucursal_id?: string; pin?: string; updated_at?: string }>,
  suc: string,
) {
  const matches = (filas || []).filter(
    (r) => normalizarSuc(r?.sucursal_id) === suc,
  );
  if (!matches.length) return null;
  matches.sort((a, b) => {
    const ta = Date.parse(a?.updated_at || "") || 0;
    const tb = Date.parse(b?.updated_at || "") || 0;
    return tb - ta;
  });
  return matches[0];
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      sucursalId?: string;
      pin?: string;
    };
    const action = String(body.action || "upsert").trim();
    const sb = getSupabaseServer();

    // status / verify: sesión opcional para status de una tienda; verify rate-limited.
    if (action === "status") {
      const suc = normalizarSuc(body.sucursalId);
      if (!suc) {
        return Response.json({ ok: false, error: "Sucursal requerida." }, { status: 400 });
      }
      const { data, error } = await sb
        .from("pos_pin_cubre_turno")
        .select("sucursal_id, pin, updated_at");
      if (error) {
        return Response.json({ ok: false, error: error.message, activo: false }, { status: 500 });
      }
      const row = elegirFila(data || [], suc);
      return Response.json({
        ok: true,
        activo: Boolean(pinLimpio(row?.pin)),
        sucursal_id: suc,
      });
    }

    if (action === "status-all") {
      const session = await getVerifiedSession();
      const gate = await requireAdminPrincipal(session);
      if (!gate.ok) {
        return Response.json({ ok: false, error: gate.error }, { status: gate.status });
      }
      const { data, error } = await sb
        .from("pos_pin_cubre_turno")
        .select("sucursal_id, pin, updated_at");
      if (error) {
        return Response.json({ ok: false, error: error.message, activos: {} }, { status: 500 });
      }
      return Response.json({ ok: true, activos: mapaActivos(data || []) });
    }

    if (action === "verify") {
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
      const pin = pinLimpio(body.pin);
      const suc = normalizarSuc(body.sucursalId);
      try {
        assertPinShape(pin);
      } catch (error) {
        return Response.json(
          {
            ok: false,
            coincide: false,
            error: error instanceof Error ? error.message : "PIN inválido.",
          },
          { status: 400 },
        );
      }
      if (!suc) {
        return Response.json(
          { ok: false, coincide: false, error: "Sucursal requerida." },
          { status: 400 },
        );
      }
      const { data, error } = await sb
        .from("pos_pin_cubre_turno")
        .select("sucursal_id, pin, updated_at");
      if (error) {
        // Sonda: no sumar fallo ni tumbar el login de empleados.
        return Response.json({
          ok: true,
          coincide: false,
          error: error.message,
        });
      }
      const row = elegirFila(data || [], suc);
      const stored = pinLimpio(row?.pin);
      const coincide = Boolean(stored) && stored === pin;
      if (!coincide) {
        // También indica si el PIN pertenece a otra tienda (sin devolver el valor).
        let otrasuc: string | null = null;
        for (const r of data || []) {
          if (pinLimpio(r.pin) === pin) {
            otrasuc = normalizarSuc(r.sucursal_id);
            break;
          }
        }
        // Sin match de cubre-turno ≠ fallo de login de empleados.
        return Response.json({
          ok: true,
          coincide: false,
          otraSucursal: otrasuc && otrasuc !== suc ? otrasuc : null,
        });
      }
      clearLoginFailures(key);
      return Response.json({ ok: true, coincide: true, sucursal_id: suc });
    }

    // Escrituras: solo administrador principal.
    const session = await getVerifiedSession();
    const gate = await requireAdminPrincipal(session);
    if (!gate.ok) {
      return Response.json({ ok: false, error: gate.error }, { status: gate.status });
    }

    const suc = normalizarSuc(body.sucursalId);
    if (!suc) {
      return Response.json({ ok: false, error: "Sucursal requerida." }, { status: 400 });
    }

    if (action === "delete") {
      const { error } = await sb
        .from("pos_pin_cubre_turno")
        .delete()
        .eq("sucursal_id", suc);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }

    const pin = pinLimpio(body.pin);
    assertPinShape(pin);
    const { error } = await sb.from("pos_pin_cubre_turno").upsert({
      sucursal_id: suc,
      pin,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    return Response.json({ ok: true, activo: true, sucursal_id: suc });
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
