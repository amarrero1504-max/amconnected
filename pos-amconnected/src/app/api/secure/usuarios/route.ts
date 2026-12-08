import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";
import { assertPinShape, hashPin, pinsMatch } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  action?: string;
  id?: string;
  ids?: string[];
  pin?: string;
  patch?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  sucursalId?: string;
  excluirUsuarioId?: string;
};

const ALLOWED_PATCH = new Set([
  "nombre",
  "rol",
  "pin",
  "activo",
  "sucursal_id",
  "tipo_empleado",
  "nomina_pagador",
  "turno_id",
  "turno_horario",
  "dispositivo_id",
  "dispositivo_id_2",
  "dispositivo_vinculado_at",
]);

function sanitizePatch(raw: Record<string, unknown> | undefined) {
  const out: Record<string, unknown> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_PATCH.has(k)) continue;
    if (k === "pin") {
      const pin = String(v ?? "").trim();
      if (!pin) continue;
      assertPinShape(pin);
      out.pin = hashPin(pin);
      continue;
    }
    if (k === "es_admin_principal") continue; // nunca desde cliente
    out[k] = v;
  }
  return out;
}

function stripPinRow(row: Record<string, unknown> | null | undefined) {
  if (!row) return null;
  const { pin: _p, ...rest } = row;
  return rest;
}

export async function POST(request: Request) {
  const session = await getVerifiedSession();
  const gate = await requireAdminPrincipal(session);
  if (!gate.ok) {
    return Response.json({ ok: false, error: gate.error }, { status: gate.status });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Body;
    const action = String(body.action || "").trim();
    const sb = getSupabaseServer();

    if (action === "list-match") {
      const { data, error } = await sb
        .from("usuarios")
        .select(
          "id, nombre, activo, sucursal_id, rol, tipo_empleado, dispositivo_id, dispositivo_id_2, es_admin_principal, nomina_pagador",
        )
        .limit(800);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, usuarios: data || [] });
    }

    if (action === "find-by-pin") {
      const pin = String(body.pin || "").trim();
      assertPinShape(pin);
      const hashed = hashPin(pin);
      const { data: byHash } = await sb
        .from("usuarios")
        .select(
          "id, nombre, rol, sucursal_id, activo, tipo_empleado, es_admin_principal",
        )
        .eq("pin", hashed)
        .limit(20);
      if (byHash?.length) {
        return Response.json({
          ok: true,
          user: stripPinRow(byHash[0] as Record<string, unknown>),
        });
      }
      const { data: candidates } = await sb
        .from("usuarios")
        .select(
          "id, nombre, rol, sucursal_id, activo, tipo_empleado, es_admin_principal, pin",
        )
        .limit(500);
      const hit = (candidates || []).find((u) => pinsMatch(u.pin as string, pin));
      if (!hit) return Response.json({ ok: true, user: null });
      return Response.json({
        ok: true,
        user: stripPinRow(hit as Record<string, unknown>),
      });
    }

    if (action === "pin-ocupado") {
      const pin = String(body.pin || "").trim();
      assertPinShape(pin);
      const suc = String(body.sucursalId || "").trim();
      const excluir = String(body.excluirUsuarioId || "").trim();
      const hashed = hashPin(pin);
      const { data: byHash } = await sb
        .from("usuarios")
        .select("id, nombre, sucursal_id, activo, pin")
        .eq("pin", hashed)
        .limit(20);
      let hits = byHash || [];
      if (!hits.length) {
        const { data: all } = await sb
          .from("usuarios")
          .select("id, nombre, sucursal_id, activo, pin")
          .limit(500);
        hits = (all || []).filter((u) => pinsMatch(u.pin as string, pin));
      }
      const match = hits.find((u) => {
        if (excluir && String(u.id) === excluir) return false;
        if (u.activo === false) return false;
        if (suc && String(u.sucursal_id || "") !== suc) return false;
        return true;
      });
      if (!match) return Response.json({ ok: true, ocupado: false });
      return Response.json({
        ok: true,
        ocupado: true,
        usuario: {
          id: match.id,
          nombre: match.nombre,
          sucursal_id: match.sucursal_id,
        },
      });
    }

    if (action === "insert") {
      const payload = sanitizePatch(body.payload || {});
      if (!payload.nombre || !payload.pin || !payload.rol) {
        return Response.json(
          { ok: false, error: "nombre, pin y rol son obligatorios." },
          { status: 400 },
        );
      }
      // Nunca crear otra cuenta es_admin_principal desde API.
      const { data, error } = await sb
        .from("usuarios")
        .insert([{ ...payload, es_admin_principal: false }])
        .select(
          "id, nombre, rol, sucursal_id, activo, tipo_empleado, es_admin_principal, nomina_pagador",
        )
        .single();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, user: data });
    }

    if (action === "update") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "id requerido." }, { status: 400 });
      }
      const patch = sanitizePatch(body.patch || {});
      if (!Object.keys(patch).length) {
        return Response.json({ ok: false, error: "Nada que actualizar." }, { status: 400 });
      }
      // No permitir tocar la cuenta principal oculta.
      const { data: target } = await sb
        .from("usuarios")
        .select("id, es_admin_principal")
        .eq("id", id)
        .maybeSingle();
      if (target?.es_admin_principal === true) {
        return Response.json(
          { ok: false, error: "El administrador principal no se modifica aquí." },
          { status: 403 },
        );
      }
      const { error } = await sb.from("usuarios").update(patch).eq("id", id);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }

    if (action === "update-many") {
      const ids = (body.ids || []).map((x) => String(x)).filter(Boolean);
      if (!ids.length) {
        return Response.json({ ok: false, error: "ids requeridos." }, { status: 400 });
      }
      const patch = sanitizePatch(body.patch || {});
      if (!Object.keys(patch).length) {
        return Response.json({ ok: false, error: "Nada que actualizar." }, { status: 400 });
      }
      const { error } = await sb
        .from("usuarios")
        .update(patch)
        .in("id", ids)
        .neq("es_admin_principal", true);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, ids });
    }

    if (action === "get") {
      const id = String(body.id || "").trim();
      const { data, error } = await sb
        .from("usuarios")
        .select(
          "id, nombre, rol, sucursal_id, activo, tipo_empleado, es_admin_principal, nomina_pagador, turno_id, turno_horario",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, user: data });
    }

    if (action === "delete") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "id requerido." }, { status: 400 });
      }
      const { data: target } = await sb
        .from("usuarios")
        .select("id, es_admin_principal")
        .eq("id", id)
        .maybeSingle();
      if (target?.es_admin_principal === true) {
        return Response.json(
          { ok: false, error: "El administrador principal no se puede eliminar." },
          { status: 403 },
        );
      }
      const { error } = await sb.from("usuarios").delete().eq("id", id);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }

    return Response.json(
      { ok: false, error: `Acción no soportada: ${action}` },
      { status: 400 },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Error en usuarios.",
      },
      { status: 500 },
    );
  }
}
