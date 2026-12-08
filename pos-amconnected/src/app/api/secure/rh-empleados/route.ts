import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_FIELDS = new Set([
  "nombre",
  "apellidos",
  "nombre_completo",
  "telefono",
  "sucursal_id",
  "tipo_empleado",
  "rol_sistema",
  "puesto",
  "estado",
  "usuario_id",
  "folio",
  "recontratable",
  "motivo_baja",
  "motivo_no_recontratable",
  "notas_baja",
  "fecha_baja",
  "fecha_alta",
  "fecha_nacimiento",
  "curp",
  "rfc",
  "nss",
  "direccion",
  "emergencia_nombre",
  "emergencia_telefono",
  "salario_diario",
  "extras",
  "updated_at",
  "activo",
  "notas",
  "ine_frente_url",
  "ine_reverso_url",
  "foto_url",
]);

function sanitizeRow(raw: Record<string, unknown> | undefined) {
  const out: Record<string, unknown> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_FIELDS.has(k)) continue;
    if (k === "extras" && v && typeof v === "object") {
      const ex = { ...(v as Record<string, unknown>) };
      // Nunca aceptar PIN móvil en claro desde el cliente.
      delete ex.ct_pin_movil;
      out.extras = ex;
      continue;
    }
    out[k] = v;
  }
  return out;
}

function stripSensitive(row: Record<string, unknown> | null | undefined) {
  if (!row) return null;
  const extras =
    row.extras && typeof row.extras === "object"
      ? { ...(row.extras as Record<string, unknown>) }
      : null;
  if (extras) {
    delete extras.ct_pin_movil;
  }
  return { ...row, extras };
}

/**
 * Escrituras RH (rh_empleados) solo con sesión de administrador principal.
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
      id?: string;
      payload?: Record<string, unknown>;
      patch?: Record<string, unknown>;
    };
    const action = String(body.action || "").trim();
    const sb = getSupabaseServer();

    if (action === "insert") {
      const row = sanitizeRow(body.payload);
      if (!row.nombre && !row.nombre_completo) {
        return Response.json(
          { ok: false, error: "Nombre requerido." },
          { status: 400 },
        );
      }
      if (!row.updated_at) row.updated_at = new Date().toISOString();

      let { data, error } = await sb
        .from("rh_empleados")
        .insert([row])
        .select("*")
        .single();

      // Compat: bases viejas sin tipo administrador.
      if (
        error &&
        String(row.tipo_empleado) === "administrador" &&
        (error.code === "23514" ||
          String(error.message || "")
            .toLowerCase()
            .includes("tipo_empleado"))
      ) {
        const retry = {
          ...row,
          tipo_empleado: "indirecto",
          rol_sistema: "Administrador",
          sucursal_id: "MAIN",
          puesto: row.puesto || "Administrador",
        };
        const res2 = await sb
          .from("rh_empleados")
          .insert([retry])
          .select("*")
          .single();
        data = res2.data;
        error = res2.error;
      }

      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, empleado: stripSensitive(data as Record<string, unknown>) });
    }

    if (action === "update") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "id requerido." }, { status: 400 });
      }
      const patch = sanitizeRow(body.patch || body.payload);
      if (!Object.keys(patch).length) {
        return Response.json({ ok: false, error: "Nada que actualizar." }, { status: 400 });
      }
      if (!patch.updated_at) patch.updated_at = new Date().toISOString();

      let { data, error } = await sb
        .from("rh_empleados")
        .update(patch)
        .eq("id", id)
        .select("*")
        .maybeSingle();

      if (
        error &&
        String(patch.tipo_empleado) === "administrador" &&
        (error.code === "23514" ||
          String(error.message || "")
            .toLowerCase()
            .includes("tipo_empleado"))
      ) {
        const retryPatch = {
          ...patch,
          tipo_empleado: "indirecto",
          rol_sistema: "Administrador",
          sucursal_id: "MAIN",
          puesto: patch.puesto || "Administrador",
        };
        const res2 = await sb
          .from("rh_empleados")
          .update(retryPatch)
          .eq("id", id)
          .select("*")
          .maybeSingle();
        data = res2.data;
        error = res2.error;
      }

      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({
        ok: true,
        empleado: stripSensitive(data as Record<string, unknown> | null),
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
        error: error instanceof Error ? error.message : "Error RH.",
      },
      { status: 500 },
    );
  }
}
