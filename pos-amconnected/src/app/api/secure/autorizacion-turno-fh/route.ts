import { getSupabaseServer } from "@/lib/supabase-server";
import {
  esAdmin,
  esSesionCt,
  esSesionSocio,
  getVerifiedSession,
  type PosAmcSession,
} from "@/lib/session";
import { resolvePinServer } from "@/lib/resolve-pin";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  loginSourceKey,
  noteLoginFailure,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_MS = 8 * 60 * 60 * 1000;
const MIN_MS = 15 * 60 * 1000;
const MAX_MS = 12 * 60 * 60 * 1000;

function normalizarSucursal(codigo: unknown): string {
  return String(codigo || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");
}

function rolPuedeAutorizar(rol: unknown): boolean {
  const r = String(rol || "").trim().toLowerCase();
  return r === "administrador" || r === "gerente";
}

function faltaTabla(error: { code?: string; message?: string } | null): boolean {
  const msg = String(error?.message || "").toLowerCase();
  const code = String(error?.code || "");
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("pos_autorizacion_turno_fh") ||
    (msg.includes("schema cache") && msg.includes("autorizacion_turno"))
  );
}

function esAdminOGerenteSesion(session: PosAmcSession | null): boolean {
  if (!session || esSesionSocio(session) || esSesionCt(session)) return false;
  return rolPuedeAutorizar(session.rol) || esAdmin(session.rol);
}

/**
 * Grants / sync / revoke / list for after-hours turn authorization.
 * Writes only happen with service role after admin/gerente PIN or session check.
 */
export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      usuarioId?: string;
      sucursalId?: string;
      duracionMs?: number;
      adminPin?: string;
      sucursal?: string;
    };
    const action = String(body.action || "").trim();
    const sb = getSupabaseServer();

    if (action === "grant") {
      const usuarioId = String(body.usuarioId || "").trim();
      const sucursalId = normalizarSucursal(body.sucursalId || body.sucursal);
      const adminPin = String(body.adminPin || "").trim();
      let duracionMs = Number(body.duracionMs);
      if (!Number.isFinite(duracionMs)) duracionMs = DEFAULT_MS;
      duracionMs = Math.min(MAX_MS, Math.max(MIN_MS, duracionMs));

      if (!usuarioId || !sucursalId) {
        return Response.json(
          { ok: false, error: "Usuario o sucursal inválidos." },
          { status: 400 },
        );
      }
      if (!adminPin) {
        return Response.json(
          { ok: false, error: "Indica el PIN del administrador." },
          { status: 400 },
        );
      }

      try {
        assertPinShape(adminPin);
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
            error:
              error instanceof Error ? error.message : "Demasiados intentos.",
          },
          { status: 429 },
        );
      }

      const { user: admin, error: pinErr } = await resolvePinServer(
        sb,
        adminPin,
        sucursalId,
      );
      if (pinErr || !admin) {
        noteLoginFailure(key);
        return Response.json(
          { ok: false, error: pinErr || "PIN incorrecto." },
          { status: 401 },
        );
      }
      if (
        !rolPuedeAutorizar(admin.rol) &&
        admin.es_admin_principal !== true
      ) {
        noteLoginFailure(key);
        return Response.json(
          {
            ok: false,
            error:
              "Solo un administrador o gerente puede autorizar la entrada.",
          },
          { status: 403 },
        );
      }
      clearLoginFailures(key);

      const ahora = Date.now();
      const expiraEn = ahora + duracionMs;
      const row = {
        usuario_id: usuarioId,
        sucursal_id: sucursalId,
        admin_id: String(admin.id),
        admin_nombre: String(admin.nombre || "Administrador"),
        otorgado_en: new Date(ahora).toISOString(),
        expira_en: new Date(expiraEn).toISOString(),
      };
      const { error } = await sb
        .from("pos_autorizacion_turno_fh")
        .upsert(row, { onConflict: "usuario_id,sucursal_id" });
      if (error) {
        if (faltaTabla(error)) {
          return Response.json({
            ok: true,
            soloLocal: true,
            aviso:
              "Falta pos_autorizacion_turno_fh. Ejecuta supabase/fix_autorizacion_turno_fuera_horario.sql.",
            entry: {
              clave: `${usuarioId}|${sucursalId}`,
              usuarioId,
              sucursal: sucursalId,
              adminId: String(admin.id),
              adminNombre: String(admin.nombre || "Administrador"),
              otorgadoEn: ahora,
              expiraEn,
            },
          });
        }
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }

      return Response.json({
        ok: true,
        entry: {
          clave: `${usuarioId}|${sucursalId}`,
          usuarioId,
          sucursal: sucursalId,
          adminId: String(admin.id),
          adminNombre: String(admin.nombre || "Administrador"),
          otorgadoEn: ahora,
          expiraEn,
        },
        admin: {
          id: admin.id,
          nombre: admin.nombre,
          rol: admin.rol,
        },
      });
    }

    const session = await getVerifiedSession();
    if (!session) {
      return Response.json({ ok: false, error: "Sesión requerida." }, { status: 401 });
    }
    if (esSesionSocio(session) || esSesionCt(session)) {
      return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
    }

    if (action === "sync") {
      const usuarioId = String(body.usuarioId || session.userId).trim();
      const sucursalId = normalizarSucursal(body.sucursalId || body.sucursal);
      if (!usuarioId || !sucursalId) {
        return Response.json(
          { ok: false, error: "Usuario o sucursal inválidos.", vigente: false },
          { status: 400 },
        );
      }
      // Solo el propio usuario o admin/gerente puede consultar.
      if (
        usuarioId !== session.userId &&
        !esAdminOGerenteSesion(session)
      ) {
        return Response.json(
          { ok: false, error: "No autorizado.", vigente: false },
          { status: 403 },
        );
      }
      const ahoraIso = new Date().toISOString();
      const { data, error } = await sb
        .from("pos_autorizacion_turno_fh")
        .select(
          "usuario_id,sucursal_id,admin_id,admin_nombre,otorgado_en,expira_en",
        )
        .eq("usuario_id", usuarioId)
        .eq("sucursal_id", sucursalId)
        .gt("expira_en", ahoraIso)
        .maybeSingle();
      if (error) {
        if (faltaTabla(error)) {
          return Response.json({ ok: true, vigente: false, aviso: true });
        }
        return Response.json(
          { ok: false, vigente: false, error: error.message },
          { status: 500 },
        );
      }
      if (!data) return Response.json({ ok: true, vigente: false });
      return Response.json({
        ok: true,
        vigente: true,
        entry: {
          clave: `${data.usuario_id}|${normalizarSucursal(data.sucursal_id)}`,
          usuarioId: String(data.usuario_id),
          sucursal: normalizarSucursal(data.sucursal_id),
          adminId: String(data.admin_id || ""),
          adminNombre: String(data.admin_nombre || "Administrador"),
          otorgadoEn: new Date(String(data.otorgado_en)).getTime(),
          expiraEn: new Date(String(data.expira_en)).getTime(),
        },
      });
    }

    if (action === "revoke") {
      if (!esAdminOGerenteSesion(session)) {
        return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
      }
      const usuarioId = String(body.usuarioId || "").trim();
      const sucursalId = normalizarSucursal(body.sucursalId || body.sucursal);
      if (!usuarioId || !sucursalId) {
        return Response.json(
          { ok: false, error: "Usuario o sucursal inválidos." },
          { status: 400 },
        );
      }
      const { error } = await sb
        .from("pos_autorizacion_turno_fh")
        .delete()
        .eq("usuario_id", usuarioId)
        .eq("sucursal_id", sucursalId);
      if (error && !faltaTabla(error)) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }

    if (action === "list") {
      if (!esAdminOGerenteSesion(session)) {
        return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
      }
      const sucursalId = body.sucursalId || body.sucursal
        ? normalizarSucursal(body.sucursalId || body.sucursal)
        : "";
      const ahoraIso = new Date().toISOString();
      let q = sb
        .from("pos_autorizacion_turno_fh")
        .select(
          "usuario_id,sucursal_id,admin_id,admin_nombre,otorgado_en,expira_en",
        )
        .gt("expira_en", ahoraIso)
        .order("expira_en", { ascending: true });
      if (sucursalId) q = q.eq("sucursal_id", sucursalId);
      const { data, error } = await q;
      if (error) {
        if (faltaTabla(error)) return Response.json({ ok: true, data: [] });
        return Response.json(
          { ok: false, data: [], error: error.message },
          { status: 500 },
        );
      }
      return Response.json({ ok: true, data: data || [] });
    }

    return Response.json({ ok: false, error: "Acción no soportada." }, { status: 400 });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "No se pudo gestionar la autorización.",
      },
      { status: 500 },
    );
  }
}
