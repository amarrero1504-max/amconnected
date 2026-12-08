import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_FIELDS = new Set([
  "slug",
  "nombre",
  "negocio",
  "contacto",
  "telefono",
  "notas",
  "activo",
  "moneda_base",
  "pct_descuento",
  "pct_empresa",
  "pct_cliente",
  "sucursal_sintetica",
]);

/** Campos que nunca se aceptan desde el browser (PIN / vínculo de cuenta). */
const FORBIDDEN = new Set(["pin_acceso", "usuario_id", "id", "created_at"]);

function slugify(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "socio";
}

function round2(n: unknown): number {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 100) / 100;
}

function stripPin(row: Record<string, unknown> | null) {
  if (!row) return null;
  const { pin_acceso: _p, ...rest } = row;
  return {
    ...rest,
    tiene_pin_acceso: Boolean(_p),
  };
}

function sanitizePatch(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw || {})) {
    if (FORBIDDEN.has(k)) continue;
    if (!ALLOWED_FIELDS.has(k)) continue;
    out[k] = v;
  }
  if (out.nombre != null) out.nombre = String(out.nombre).trim();
  if (out.slug != null) out.slug = slugify(String(out.slug));
  if (out.negocio != null) out.negocio = String(out.negocio).trim() || null;
  if (out.contacto != null) out.contacto = String(out.contacto).trim() || null;
  if (out.telefono != null) out.telefono = String(out.telefono).trim() || null;
  if (out.notas != null) out.notas = String(out.notas).trim() || null;
  if (out.moneda_base != null) out.moneda_base = round2(out.moneda_base);
  if (out.pct_descuento != null) out.pct_descuento = Number(out.pct_descuento);
  if (out.pct_empresa != null) out.pct_empresa = Number(out.pct_empresa);
  if (out.pct_cliente != null) out.pct_cliente = Number(out.pct_cliente);
  if (out.activo != null) out.activo = out.activo !== false;
  out.updated_at = new Date().toISOString();
  return out;
}

function faltaTablaClientes(error: { code?: string; message?: string } | null): boolean {
  const msg = String(error?.message || "").toLowerCase();
  return (
    error?.code === "42P01" ||
    msg.includes("clientes_maquinas") ||
    msg.includes("schema cache") ||
    msg.includes("does not exist")
  );
}

/**
 * CRUD de socios (clientes_maquinas) solo admin principal.
 * PIN y usuario_id no se escriben aquí (usar /api/secure/socio-pin y usuarios).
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
      desactivarUsuario?: boolean;
    };
    const action = String(body.action || "").trim();
    const sb = getSupabaseServer();

    if (action === "create") {
      const raw = body.payload || {};
      const nombre = String(raw.nombre || "").trim();
      if (!nombre) {
        return Response.json(
          { ok: false, error: "Indica el nombre del cliente." },
          { status: 400 },
        );
      }
      let slug = slugify(String(raw.slug || nombre));
      const payload = sanitizePatch({
        slug,
        nombre,
        negocio: raw.negocio,
        contacto: raw.contacto,
        telefono: raw.telefono,
        notas: raw.notas,
        activo: raw.activo !== false,
        moneda_base: raw.moneda_base ?? 10000,
        pct_descuento: raw.pct_descuento ?? 0.15,
        pct_empresa: raw.pct_empresa ?? 0.6,
        pct_cliente: raw.pct_cliente ?? 0.4,
      });
      payload.created_at = new Date().toISOString();

      let { data, error } = await sb
        .from("clientes_maquinas")
        .insert([payload])
        .select(
          "id, slug, nombre, negocio, contacto, telefono, notas, activo, moneda_base, pct_descuento, pct_empresa, pct_cliente, usuario_id, pin_acceso, created_at, updated_at",
        )
        .single();

      if (error && (error.code === "23505" || String(error.message || "").toLowerCase().includes("duplicate"))) {
        payload.slug = `${slug}-${Date.now().toString(36).slice(-3)}`;
        const retry = await sb
          .from("clientes_maquinas")
          .insert([payload])
          .select(
            "id, slug, nombre, negocio, contacto, telefono, notas, activo, moneda_base, pct_descuento, pct_empresa, pct_cliente, usuario_id, pin_acceso, created_at, updated_at",
          )
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) {
        if (faltaTablaClientes(error)) {
          return Response.json(
            {
              ok: false,
              error:
                "Falta la tabla clientes_maquinas. Ejecuta supabase/fix_clientes_maquinas.sql en Supabase.",
            },
            { status: 503 },
          );
        }
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, cliente: stripPin(data as Record<string, unknown>) });
    }

    if (action === "update") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "Cliente inválido." }, { status: 400 });
      }
      const patch = sanitizePatch(body.patch || {});
      delete patch.created_at;
      const { data, error } = await sb
        .from("clientes_maquinas")
        .update(patch)
        .eq("id", id)
        .select(
          "id, slug, nombre, negocio, contacto, telefono, notas, activo, moneda_base, pct_descuento, pct_empresa, pct_cliente, usuario_id, pin_acceso, created_at, updated_at",
        )
        .single();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, cliente: stripPin(data as Record<string, unknown>) });
    }

    if (action === "delete") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "Cliente inválido." }, { status: 400 });
      }

      if (body.desactivarUsuario !== false) {
        const { data: row } = await sb
          .from("clientes_maquinas")
          .select("usuario_id")
          .eq("id", id)
          .maybeSingle();
        const uid = String(row?.usuario_id || "").trim();
        if (uid && !uid.startsWith("local-") && !uid.startsWith("socio-")) {
          await sb
            .from("usuarios")
            .update({ activo: false })
            .eq("id", uid);
        }
      }

      const { data, error } = await sb
        .from("clientes_maquinas")
        .update({ activo: false, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select(
          "id, slug, nombre, negocio, contacto, telefono, notas, activo, moneda_base, pct_descuento, pct_empresa, pct_cliente, usuario_id, pin_acceso, created_at, updated_at",
        )
        .single();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, cliente: stripPin(data as Record<string, unknown>) });
    }

    return Response.json({ ok: false, error: "Acción no soportada." }, { status: 400 });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Error en clientes_maquinas.",
      },
      { status: 500 },
    );
  }
}
