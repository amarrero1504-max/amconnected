import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";
import { assertPinShape, hashPin } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function slugRepartidorId(nombre: string) {
  const base = String(nombre || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
  return base ? `rep_${base}` : "";
}

/**
 * CRUD de recolectores (repartidores) solo con sesión de administrador principal.
 * Hashea PIN al guardar.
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
      nombre?: string;
      pin?: string;
      activo?: boolean;
    };
    const action = String(body.action || "").trim();
    const sb = getSupabaseServer();

    if (action === "insert") {
      const nom = String(body.nombre || "").trim();
      const rawId = String(body.id || "").trim();
      const rid = rawId
        ? slugRepartidorId(rawId.replace(/^rep[_-]?/i, "") || nom)
        : slugRepartidorId(nom);
      const pin = String(body.pin || "").trim();
      if (!rid) {
        return Response.json({ ok: false, error: "ID de recolector inválido." }, { status: 400 });
      }
      if (!nom) {
        return Response.json({ ok: false, error: "Escribe el nombre." }, { status: 400 });
      }
      assertPinShape(pin);
      if (!/^\d{4}$/.test(pin)) {
        return Response.json({ ok: false, error: "PIN debe ser 4 dígitos." }, { status: 400 });
      }
      if (/\s/.test(rid) || !/^rep_[a-z0-9_]+$/.test(rid)) {
        return Response.json(
          { ok: false, error: "ID inválido. Usa solo letras/números." },
          { status: 400 },
        );
      }
      const { error } = await sb.from("repartidores").insert({
        id: rid,
        nombre: nom,
        pin: hashPin(pin),
        activo: true,
      });
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, id: rid });
    }

    if (action === "update") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "Recolector no válido." }, { status: 400 });
      }
      const patch: Record<string, unknown> = {};
      if (body.nombre != null) patch.nombre = String(body.nombre).trim();
      if (body.pin != null) {
        const pin = String(body.pin).trim();
        assertPinShape(pin);
        if (!/^\d{4}$/.test(pin)) {
          return Response.json({ ok: false, error: "PIN debe ser 4 dígitos." }, { status: 400 });
        }
        patch.pin = hashPin(pin);
      }
      if (body.activo != null) patch.activo = Boolean(body.activo);
      if (!Object.keys(patch).length) {
        return Response.json({ ok: false, error: "Nada que actualizar." }, { status: 400 });
      }
      const { error } = await sb.from("repartidores").update(patch).eq("id", id);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true });
    }

    if (action === "delete") {
      const id = String(body.id || "").trim();
      if (!id) {
        return Response.json({ ok: false, error: "Recolector inválido." }, { status: 400 });
      }
      const { count, error: cErr } = await sb
        .from("transito_efectivo")
        .select("id", { count: "exact", head: true })
        .eq("repartidor_id", id);
      if (cErr) {
        return Response.json({ ok: false, error: cErr.message }, { status: 500 });
      }
      if ((count || 0) > 0) {
        return Response.json(
          {
            ok: false,
            error: `No se puede eliminar: tiene ${count} movimiento(s) vinculado(s). Desactívalo en su lugar.`,
          },
          { status: 409 },
        );
      }
      const { error } = await sb.from("repartidores").delete().eq("id", id);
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
        error: error instanceof Error ? error.message : "Error repartidores.",
      },
      { status: 500 },
    );
  }
}
