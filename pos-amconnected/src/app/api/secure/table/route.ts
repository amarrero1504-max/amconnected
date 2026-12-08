import { getSupabaseServer } from "@/lib/supabase-server";
import {
  esAdmin,
  esSesionCt,
  esSesionSocio,
  getVerifiedSession,
} from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tablas que el browser no puede tocar con la anon key; pasan por aquí con sesión. */
const ALLOWED_TABLES = new Set([
  "usuarios",
  "clientes_maquinas",
  "clientes_maquinas_moneda",
  "repartidores",
  "transito_efectivo",
  "contabilidad_notificaciones",
  "pos_autorizacion_turno_fh",
  "pos_cubre_solicitudes",
  "rh_recontratacion_pins",
  "rh_empleados",
  "prestamos",
  "prestamos_interarea",
  "vales",
  "pagares",
  "fondo_prestamos_mov",
  "cortes_caja",
  "cortes_contabilidad_cierres",
  "cortes_contabilidad_gastos",
  "cortes_contabilidad_estado",
  "cortes_contabilidad_folios",
  "gastos_evidencia",
  "gastos_evidencia_archivos",
  "nomina_periodos",
  "nomina_lineas",
  "asistencias",
]);

/** Escrituras a estas tablas van por rutas /api/secure/* dedicadas (admin principal). */
const READ_ONLY_TABLES = new Set([
  "usuarios",
  "repartidores",
  "clientes_maquinas",
  "pos_autorizacion_turno_fh",
  "rh_empleados",
]);

/** CT móvil: solo SELECT a estas tablas (sus coberturas + catálogo RH mínimo). */
const CT_READ_TABLES = new Set(["pos_cubre_solicitudes", "rh_empleados"]);

const PIN_COLS: Record<string, string[]> = {
  usuarios: ["pin"],
  clientes_maquinas: ["pin_acceso"],
  repartidores: ["pin"],
};

const RH_PII_COLS = [
  "curp",
  "rfc",
  "nss",
  "salario_diario",
  "direccion",
  "emergencia_nombre",
  "emergencia_telefono",
  "ine_frente_url",
  "ine_reverso_url",
  "motivo_baja",
  "motivo_no_recontratable",
  "notas_baja",
  "notas",
];

type Filter =
  | { op: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "like" | "ilike"; column: string; value: unknown }
  | { op: "in"; column: string; value: unknown[] }
  | { op: "is"; column: string; value: null | boolean }
  | { op: "not"; column: string; value: { op: string; value: unknown } };

type Body = {
  table?: string;
  method?: "select" | "insert" | "update" | "delete" | "upsert";
  columns?: string;
  values?: unknown;
  filters?: Filter[];
  order?: { column: string; ascending?: boolean }[];
  limit?: number;
  range?: { from: number; to: number };
  single?: boolean;
  maybeSingle?: boolean;
  head?: boolean;
  count?: "exact" | "planned" | "estimated" | null;
  onConflict?: string;
};

function stripSecrets(
  table: string,
  row: unknown,
  opts: { stripRhPii?: boolean } = {},
): unknown {
  if (!row || typeof row !== "object") return row;
  if (Array.isArray(row)) return row.map((r) => stripSecrets(table, r, opts));
  const out: Record<string, unknown> = { ...(row as Record<string, unknown>) };
  const cols = PIN_COLS[table] || [];
  for (const c of cols) {
    if (c in out) {
      const had = out[c] != null && String(out[c]).length > 0;
      delete out[c];
      if (c === "pin_acceso") out.tiene_pin_acceso = had;
    }
  }
  if (opts.stripRhPii && table === "rh_empleados") {
    for (const c of RH_PII_COLS) delete out[c];
  }
  return out;
}

function forceEqFilter(filters: Filter[] | undefined, column: string, value: unknown): Filter[] {
  const next = (filters || []).filter((f) => !(f && f.column === column && f.op === "eq"));
  next.push({ op: "eq", column, value });
  return next;
}

function sanitizeSelectColumns(table: string, columns: string | undefined): string {
  let cols = String(columns || "*").trim() || "*";
  const ban = PIN_COLS[table] || [];
  if (!ban.length) return cols;
  if (cols === "*") {
    // Evitar SELECT * que traería pin; el strip post-query es backup.
    return cols;
  }
  const parts = cols.split(",").map((p) => p.trim()).filter(Boolean);
  const filtered = parts.filter((p) => {
    const name = p.split(":")[0].trim().replace(/^"|"$/g, "");
    return !ban.includes(name);
  });
  return filtered.length ? filtered.join(",") : "id";
}

function applyFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  q: any,
  filters: Filter[] | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  let out = q;
  for (const f of filters || []) {
    if (!f || !f.column) continue;
    switch (f.op) {
      case "eq":
        out = out.eq(f.column, f.value);
        break;
      case "neq":
        out = out.neq(f.column, f.value);
        break;
      case "gt":
        out = out.gt(f.column, f.value);
        break;
      case "gte":
        out = out.gte(f.column, f.value);
        break;
      case "lt":
        out = out.lt(f.column, f.value);
        break;
      case "lte":
        out = out.lte(f.column, f.value);
        break;
      case "like":
        out = out.like(f.column, f.value);
        break;
      case "ilike":
        out = out.ilike(f.column, f.value);
        break;
      case "in":
        out = out.in(f.column, Array.isArray(f.value) ? f.value : []);
        break;
      case "is":
        out = out.is(f.column, f.value);
        break;
      case "not":
        if (f.value && typeof f.value === "object") {
          out = out.not(f.column, (f.value as { op: string }).op, (f.value as { value: unknown }).value);
        }
        break;
      default:
        break;
    }
  }
  return out;
}

function stripWritePayload(table: string, values: unknown): unknown {
  if (values == null) return values;
  if (Array.isArray(values)) {
    return values.map((v) => stripWritePayload(table, v));
  }
  if (typeof values !== "object") return values;
  const out: Record<string, unknown> = { ...(values as Record<string, unknown>) };
  for (const c of PIN_COLS[table] || []) delete out[c];
  if (table === "usuarios") {
    delete out.es_admin_principal;
    delete out.pin;
  }
  if (table === "clientes_maquinas") {
    delete out.pin_acceso;
    delete out.usuario_id;
  }
  if (table === "repartidores") {
    delete out.pin;
  }
  // PIN temporal de CT solo lo genera /api/secure/cubre-solicitudes.
  // El proxy sí permite limpiarlo (null) al cancelar desde el POS.
  if (table === "pos_cubre_solicitudes" && out.pin_temporal != null) {
    delete out.pin_temporal;
  }
  return out;
}

/**
 * Proxy autenticado (cookie iron-session) hacia tablas sensibles.
 * Service role en el host; el browser deja de usar la anon key para estas tablas.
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
    const body = (await request.json().catch(() => ({}))) as Body;
    const table = String(body.table || "").trim();
    const method = String(body.method || "select").trim() as Body["method"];
    const ctSession = esSesionCt(session);

    if (!ALLOWED_TABLES.has(table)) {
      return Response.json({ ok: false, error: "Tabla no permitida." }, { status: 400 });
    }
    if (!method || !["select", "insert", "update", "delete", "upsert"].includes(method)) {
      return Response.json({ ok: false, error: "Método no soportado." }, { status: 400 });
    }

    // CT móvil: solo lectura de sus coberturas y RH (sin PII fiscal/salario).
    if (ctSession) {
      if (method !== "select" || !CT_READ_TABLES.has(table)) {
        return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
      }
      const ctRhId = String(session.ctRhId || "").trim();
      if (table === "pos_cubre_solicitudes" && !ctRhId) {
        return Response.json({ ok: false, error: "Sesión CT incompleta." }, { status: 403 });
      }
    }

    if (method !== "select" && READ_ONLY_TABLES.has(table)) {
      return Response.json(
        {
          ok: false,
          error:
            "Esta tabla solo se modifica por APIs /api/secure dedicadas (admin).",
        },
        { status: 403 },
      );
    }

    // Escrituras de efectivo / notificaciones / moneda: sesión de usuario real.
    if (method !== "select" && !esAdmin(session.rol)) {
      const rol = String(session.rol || "").toLowerCase();
      const allowedOps =
        rol === "gerente" ||
        rol === "cajero" ||
        rol === "vendedor" ||
        rol === "almacenista" ||
        rol === "repartidor" ||
        Boolean(session.userId);
      if (!allowedOps) {
        return Response.json({ ok: false, error: "No autorizado." }, { status: 403 });
      }
    }

    let filters = body.filters;
    if (ctSession && table === "pos_cubre_solicitudes") {
      filters = forceEqFilter(filters, "ct_rh_id", String(session.ctRhId));
    }
    if (ctSession && table === "rh_empleados") {
      // Catálogo CT / lectura propia: no planta completa.
      filters = forceEqFilter(filters, "tipo_empleado", "cubre_turno");
    }

    const sb = getSupabaseServer();
    const cols = sanitizeSelectColumns(table, body.columns);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any;

    if (method === "select") {
      const opts: { count?: "exact" | "planned" | "estimated"; head?: boolean } = {};
      if (body.count) opts.count = body.count;
      if (body.head) opts.head = true;
      q = sb.from(table).select(cols, opts);
    } else if (method === "insert") {
      q = sb.from(table).insert(stripWritePayload(table, body.values) as never);
      if (!body.head) q = q.select(cols === "*" ? "*" : cols);
    } else if (method === "update") {
      q = sb.from(table).update(stripWritePayload(table, body.values) as never);
      if (!body.head) q = q.select(cols === "*" ? "*" : cols);
    } else if (method === "delete") {
      q = sb.from(table).delete();
      if (!body.head) q = q.select(cols === "*" ? "*" : cols);
    } else if (method === "upsert") {
      q = sb.from(table).upsert(stripWritePayload(table, body.values) as never, {
        onConflict: body.onConflict,
      });
      if (!body.head) q = q.select(cols === "*" ? "*" : cols);
    }

    q = applyFilters(q, filters);

    for (const o of body.order || []) {
      if (!o?.column) continue;
      q = q.order(o.column, { ascending: o.ascending !== false });
    }
    if (typeof body.limit === "number" && Number.isFinite(body.limit)) {
      q = q.limit(Math.min(2000, Math.max(1, body.limit)));
    }
    if (body.range && Number.isFinite(body.range.from) && Number.isFinite(body.range.to)) {
      q = q.range(body.range.from, body.range.to);
    }
    if (body.single) q = q.single();
    else if (body.maybeSingle) q = q.maybeSingle();

    const { data, error, count, status, statusText } = await q;
    if (error) {
      return Response.json(
        {
          ok: false,
          error: error.message,
          code: error.code,
          details: error.details,
          hint: error.hint,
          data: null,
          count: count ?? null,
        },
        { status: 400 },
      );
    }

    return Response.json({
      ok: true,
      data: stripSecrets(table, data, { stripRhPii: ctSession }),
      count: count ?? null,
      status: status ?? 200,
      statusText: statusText || "OK",
      error: null,
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Error en proxy de tabla.",
        data: null,
      },
      { status: 500 },
    );
  }
}
