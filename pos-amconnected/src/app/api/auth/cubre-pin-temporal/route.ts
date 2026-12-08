import { getSupabaseServer } from "@/lib/supabase-server";
import { setSession } from "@/lib/session";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  loginSourceKey,
  noteLoginFailure,
} from "@/lib/rate-limit";
import {
  construirUsuarioDesdeSolicitudCt,
  normalizarCodigoTienda,
  resolverPinTemporalEncontrado,
  solicitudPublica,
  type SolicitudCtRow,
} from "@/lib/cubre-pin-temporal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function faltaTabla(error: { code?: string; message?: string } | null): boolean {
  const msg = String(error?.message || "").toLowerCase();
  return (
    error?.code === "42P01" ||
    (msg.includes("pos_cubre_solicitudes") &&
      (msg.includes("does not exist") || msg.includes("schema cache")))
  );
}

/**
 * Valida PIN temporal de cobertura CT en el servidor.
 * Rate-limit por IP; nunca consulta pos_cubre_solicitudes desde el browser.
 */
export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
      login?: boolean;
    };
    const pin = String(body.pin || "").trim();
    const sucursalId = normalizarCodigoTienda(body.sucursalId);
    const crearSesion = body.login !== false;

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

    if (!sucursalId) {
      return Response.json(
        { ok: false, error: "Sucursal inválida." },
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
    let rows: SolicitudCtRow[] = [];
    const { data, error } = await sb
      .from("pos_cubre_solicitudes")
      .select(
        "id, estado, pin_temporal, sucursal_id, fecha, turno_id, turno_etiqueta, pin_valido_desde, pin_valido_hasta, ct_nombre, ct_telefono, ct_rh_id, aceptada_at",
      )
      .eq("pin_temporal", pin)
      .in("estado", ["aceptada", "cumplida"])
      .order("aceptada_at", { ascending: false })
      .limit(10);

    if (error) {
      if (faltaTabla(error)) {
        noteLoginFailure(key);
        return Response.json({
          ok: true,
          match: false,
          faltaTabla: true,
          razon: "falta_tabla",
          error:
            "Falta la tabla de coberturas CT. Ejecuta supabase/fix_cubre_solicitudes.sql en Supabase.",
        });
      }
      // Columna aceptada_at puede faltar.
      const retry = await sb
        .from("pos_cubre_solicitudes")
        .select(
          "id, estado, pin_temporal, sucursal_id, fecha, turno_id, turno_etiqueta, pin_valido_desde, pin_valido_hasta, ct_nombre, ct_telefono, ct_rh_id",
        )
        .eq("pin_temporal", pin)
        .in("estado", ["aceptada", "cumplida"])
        .limit(10);
      if (retry.error) {
        if (faltaTabla(retry.error)) {
          noteLoginFailure(key);
          return Response.json({
            ok: true,
            match: false,
            faltaTabla: true,
            razon: "falta_tabla",
            error:
              "Falta la tabla de coberturas CT. Ejecuta supabase/fix_cubre_solicitudes.sql en Supabase.",
          });
        }
        noteLoginFailure(key);
        return Response.json(
          { ok: false, error: retry.error.message },
          { status: 500 },
        );
      }
      rows = (retry.data || []) as SolicitudCtRow[];
    } else {
      rows = (data || []) as SolicitudCtRow[];
    }
    if (!rows.length) {
      noteLoginFailure(key);
      return Response.json({ ok: true, match: false });
    }

    const resolved = resolverPinTemporalEncontrado(rows, sucursalId, new Date());
    if (!resolved.ok) {
      noteLoginFailure(key);
      return Response.json({
        ok: true,
        match: false,
        razon: resolved.razon || null,
        error: resolved.error || null,
      });
    }

    clearLoginFailures(key);
    const usuario = construirUsuarioDesdeSolicitudCt(resolved.solicitud);
    const userId =
      resolved.solicitud.ct_rh_id != null
        ? `ct-temp-${resolved.solicitud.ct_rh_id}`
        : `ct-sol-${resolved.solicitud.id || "anon"}`;

    if (crearSesion) {
      await setSession({
        userId,
        nombre: usuario.nombre,
        rol: "Cajero",
        sucursalId: usuario.sucursal_id,
        esAdminPrincipal: false,
        kind: "ct_temp",
        ctRhId: resolved.solicitud.ct_rh_id
          ? String(resolved.solicitud.ct_rh_id)
          : null,
      });
    }

    return Response.json({
      ok: true,
      match: true,
      usuario,
      solicitud: solicitudPublica(resolved.solicitud),
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo validar el PIN temporal.",
      },
      { status: 500 },
    );
  }
}
