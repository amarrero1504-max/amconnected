import { randomInt } from "node:crypto";
import { getSupabaseServer } from "@/lib/supabase-server";
import {
  esSesionCt,
  esSesionSocio,
  getVerifiedSession,
  type PosAmcSession,
} from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";
import { hashPin, isHashedPinValue, pinsMatch } from "@/lib/rate-limit";
import {
  etiquetaTiendaSimple,
  normalizarCodigoTienda,
  solicitudPublica,
  ventanaPinParaFecha,
} from "@/lib/cubre-pin-temporal";
import { esAdmin } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function genPin4(): string {
  return String(randomInt(1000, 9999));
}

async function pinOcupadoEnSucursal(
  sb: ReturnType<typeof getSupabaseServer>,
  pin: string,
  sucursalId: string,
): Promise<boolean> {
  const hashed = hashPin(pin);
  const { data } = await sb
    .from("usuarios")
    .select("id, pin, sucursal_id, rol")
    .limit(400);
  const suc = normalizarCodigoTienda(sucursalId);
  return (data || []).some((u) => {
    const stored = String(u.pin || "");
    if (!stored) return false;
    const sameSuc =
      !u.sucursal_id ||
      normalizarCodigoTienda(u.sucursal_id) === suc ||
      String(u.rol || "").trim() === "Administrador";
    if (!sameSuc) return false;
    if (isHashedPinValue(stored)) return stored === hashed;
    return pinsMatch(stored, pin);
  });
}

async function notify(
  sb: ReturnType<typeof getSupabaseServer>,
  row: {
    sucursal_id: string;
    tipo: string;
    ref_id: string;
    titulo: string;
    mensaje: string;
  },
) {
  try {
    await sb.from("contabilidad_notificaciones").insert([
      {
        sucursal_id: row.sucursal_id || "MAIN",
        tipo: row.tipo,
        ref_tabla: "pos_cubre_solicitudes",
        ref_id: row.ref_id,
        titulo: row.titulo,
        mensaje: row.mensaje,
        estado: "pendiente",
        leida: false,
      },
    ]);
  } catch {
    /* best-effort */
  }
}

function puedeAceptarRechazar(
  session: PosAmcSession,
  ctRhId: string | null | undefined,
): boolean {
  if (session.esAdminPrincipal === true && esAdmin(session.rol)) return true;
  // CT móvil: solo su propia solicitud.
  if (session.kind === "ct" && session.ctRhId && ctRhId) {
    return String(session.ctRhId) === String(ctRhId);
  }
  return false;
}

/**
 * Mutaciones de coberturas CT (solicitar / aceptar / rechazar).
 * El PIN temporal solo se genera en el servidor al aceptar.
 */
export async function POST(request: Request) {
  const session = await getVerifiedSession();
  if (!session) {
    return Response.json({ ok: false, error: "Sesión requerida." }, { status: 401 });
  }
  if (esSesionSocio(session)) {
    return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      solicitudId?: string;
      motivo?: string;
      payload?: Record<string, unknown>;
    };
    const action = String(body.action || "").trim();
    const sb = getSupabaseServer();

    if (action === "aceptar") {
      const solicitudId = String(body.solicitudId || "").trim();
      if (!solicitudId) {
        return Response.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
      }
      const { data: prev, error } = await sb
        .from("pos_cubre_solicitudes")
        .select("*")
        .eq("id", solicitudId)
        .maybeSingle();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      if (!prev) {
        return Response.json({ ok: false, error: "Solicitud no encontrada." }, { status: 404 });
      }
      if (String(prev.estado) !== "solicitada") {
        return Response.json(
          { ok: false, error: `La solicitud ya está en estado «${prev.estado}».` },
          { status: 409 },
        );
      }
      if (!puedeAceptarRechazar(session, prev.ct_rh_id)) {
        // Admin principal live check as fallback.
        const gate = await requireAdminPrincipal(session);
        if (!gate.ok) {
          return Response.json(
            { ok: false, error: "Solo el CT asignado (o el admin principal) puede aceptar." },
            { status: 403 },
          );
        }
      }

      let pin = genPin4();
      for (let i = 0; i < 10; i += 1) {
        const ocupado = await pinOcupadoEnSucursal(
          sb,
          pin,
          String(prev.sucursal_id || ""),
        );
        if (!ocupado) break;
        pin = genPin4();
      }

      const ahora = new Date().toISOString();
      const ventana = ventanaPinParaFecha(
        String(prev.fecha || ""),
        prev.turno_id,
        prev.turno_etiqueta,
      );
      const payloadFull = {
        estado: "aceptada",
        pin_temporal: pin,
        pin_valido_desde: ventana.pin_valido_desde,
        pin_valido_hasta: ventana.pin_valido_hasta,
        aceptada_at: ahora,
        updated_at: ahora,
      };
      let { data, error: upErr } = await sb
        .from("pos_cubre_solicitudes")
        .update(payloadFull)
        .eq("id", solicitudId)
        .select("*")
        .single();
      if (upErr && /pin_valido|column|schema cache/i.test(String(upErr.message || ""))) {
        ({ data, error: upErr } = await sb
          .from("pos_cubre_solicitudes")
          .update({
            estado: "aceptada",
            pin_temporal: pin,
            aceptada_at: ahora,
            updated_at: ahora,
          })
          .eq("id", solicitudId)
          .select("*")
          .single());
      }
      if (upErr) {
        return Response.json({ ok: false, error: upErr.message }, { status: 500 });
      }
      if (data && !data.pin_temporal) {
        data = { ...data, pin_temporal: pin, ...ventana };
      }

      await notify(sb, {
        sucursal_id: String(prev.sucursal_id || "MAIN"),
        tipo: "ct_aceptada",
        ref_id: String(data.id),
        titulo: `CT aceptó · ${etiquetaTiendaSimple(prev.sucursal_id)}`,
        mensaje:
          `${prev.ct_nombre} aceptó cubrir ${prev.fecha} en ${etiquetaTiendaSimple(prev.sucursal_id)}. ` +
          `PIN temporal: ${pin} (solo esa tienda/fecha; se cierra 60 min después del turno).`,
      });

      return Response.json({
        ok: true,
        pin,
        solicitud: solicitudPublica(data),
        mensaje:
          `Aceptado. PIN temporal ${pin} para ${etiquetaTiendaSimple(prev.sucursal_id)} · ${prev.fecha}. ` +
          "Válido ese día/turno; se cierra 60 min después del fin del turno.",
      });
    }

    if (action === "rechazar") {
      const solicitudId = String(body.solicitudId || "").trim();
      if (!solicitudId) {
        return Response.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
      }
      const { data: prev, error } = await sb
        .from("pos_cubre_solicitudes")
        .select("*")
        .eq("id", solicitudId)
        .maybeSingle();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      if (!prev) {
        return Response.json({ ok: false, error: "Solicitud no encontrada." }, { status: 404 });
      }
      if (String(prev.estado) !== "solicitada") {
        return Response.json(
          { ok: false, error: `La solicitud ya está en estado «${prev.estado}».` },
          { status: 409 },
        );
      }
      if (!puedeAceptarRechazar(session, prev.ct_rh_id)) {
        const gate = await requireAdminPrincipal(session);
        if (!gate.ok) {
          return Response.json(
            { ok: false, error: "Solo el CT asignado (o el admin principal) puede rechazar." },
            { status: 403 },
          );
        }
      }
      const ahora = new Date().toISOString();
      const { data, error: upErr } = await sb
        .from("pos_cubre_solicitudes")
        .update({
          estado: "rechazada",
          rechazo_motivo: body.motivo || null,
          updated_at: ahora,
        })
        .eq("id", solicitudId)
        .eq("estado", "solicitada")
        .select("*")
        .single();
      if (upErr) {
        return Response.json({ ok: false, error: upErr.message }, { status: 500 });
      }
      return Response.json({
        ok: true,
        solicitud: solicitudPublica(data),
      });
    }

    if (action === "solicitar") {
      // Solo personal de tienda / admin (no CT temp, no socio).
      if (esSesionCt(session) && session.kind === "ct_temp") {
        return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
      }
      const payload = body.payload || {};
      const sucursal_id = normalizarCodigoTienda(payload.sucursal_id);
      const fecha = String(payload.fecha || "").slice(0, 10);
      const ctRhId = String(payload.ct_rh_id || "").trim();
      if (!sucursal_id || !fecha || !ctRhId) {
        return Response.json(
          { ok: false, error: "Faltan sucursal, fecha o CT." },
          { status: 400 },
        );
      }
      const { data: ct, error: ctErr } = await sb
        .from("rh_empleados")
        .select("id, nombre, apellidos, nombre_completo, telefono, extras, estado, tipo_empleado")
        .eq("id", ctRhId)
        .maybeSingle();
      if (ctErr) {
        return Response.json({ ok: false, error: ctErr.message }, { status: 500 });
      }
      if (!ct || ct.tipo_empleado !== "cubre_turno" || ct.estado === "baja") {
        return Response.json({ ok: false, error: "CT inválido." }, { status: 400 });
      }
      const nombre =
        String(ct.nombre_completo || "").trim() ||
        [ct.nombre, ct.apellidos].filter(Boolean).join(" ").trim() ||
        "Cubre turno";
      const ventana = ventanaPinParaFecha(
        fecha,
        payload.turno_id ? String(payload.turno_id) : null,
        payload.turno_etiqueta ? String(payload.turno_etiqueta) : null,
      );
      const row = {
        sucursal_id,
        fecha,
        turno_id: payload.turno_id || null,
        turno_etiqueta: payload.turno_etiqueta || null,
        empleado_planta_id: payload.empleado_planta_id || null,
        empleado_planta_nombre: payload.empleado_planta_nombre || null,
        plan_fila_id: payload.plan_fila_id || null,
        plan_dia: payload.plan_dia != null ? Number(payload.plan_dia) : null,
        ct_rh_id: ctRhId,
        ct_nombre: nombre,
        ct_telefono: ct.telefono || null,
        solicitado_por_id: session.userId,
        solicitado_por_nombre: session.nombre,
        estado: "solicitada",
        pin_temporal: null,
        pin_valido_desde: ventana.pin_valido_desde,
        pin_valido_hasta: ventana.pin_valido_hasta,
        notas: payload.notas || null,
      };
      const { data, error } = await sb
        .from("pos_cubre_solicitudes")
        .insert([row])
        .select("*")
        .single();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      await notify(sb, {
        sucursal_id,
        tipo: "ct_solicitud",
        ref_id: String(data.id),
        titulo: `CT solicitado · ${etiquetaTiendaSimple(sucursal_id)}`,
        mensaje:
          `${nombre}: te solicitan cubrir ${fecha}` +
          (payload.turno_etiqueta ? ` (${payload.turno_etiqueta})` : "") +
          ` en ${etiquetaTiendaSimple(sucursal_id)}. ` +
          `Solicitó: ${session.nombre || "caja"}.`,
      });
      return Response.json({
        ok: true,
        solicitud: solicitudPublica(data),
        mensaje:
          `Solicitud enviada a ${nombre} para ${etiquetaTiendaSimple(sucursal_id)} · ${fecha}. ` +
          "El CT la ve en su celular (PIN móvil). Al aceptar se genera PIN temporal solo para esa tienda/fecha.",
      });
    }

    return Response.json({ ok: false, error: "Acción no soportada." }, { status: 400 });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar la cobertura CT.",
      },
      { status: 500 },
    );
  }
}
