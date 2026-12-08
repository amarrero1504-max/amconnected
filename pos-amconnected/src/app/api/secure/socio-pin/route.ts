import { getSupabaseServer } from "@/lib/supabase-server";
import { getVerifiedSession } from "@/lib/session";
import { requireAdminPrincipal } from "@/lib/admin";
import { assertPinShape, hashPin, pinsMatch } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Guardar / quitar PIN de acceso Socio 3B (admin principal).
 * Persiste hash; nunca devuelve el PIN en claro.
 */
export async function POST(request: Request) {
  const session = await getVerifiedSession();
  const gate = await requireAdminPrincipal(session);
  if (!gate.ok) {
    return Response.json({ ok: false, error: gate.error }, { status: gate.status });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      clienteId?: string;
      pin?: string | null;
    };
    const clienteId = String(body.clienteId || "").trim();
    if (!clienteId) {
      return Response.json({ ok: false, error: "Socio inválido." }, { status: 400 });
    }

    const sb = getSupabaseServer();
    const pinRaw = body.pin == null ? "" : String(body.pin).trim();

    if (!pinRaw) {
      const { error } = await sb
        .from("clientes_maquinas")
        .update({ pin_acceso: null, updated_at: new Date().toISOString() })
        .eq("id", clienteId);
      if (error) {
        return Response.json({ ok: false, error: error.message }, { status: 500 });
      }
      return Response.json({ ok: true, tiene_pin_acceso: false });
    }

    assertPinShape(pinRaw);
    if (pinRaw.length < 4) {
      return Response.json(
        { ok: false, error: "El PIN debe tener al menos 4 caracteres." },
        { status: 400 },
      );
    }
    const hashed = hashPin(pinRaw);

    const { data: otros } = await sb
      .from("clientes_maquinas")
      .select("id, nombre, pin_acceso")
      .neq("id", clienteId)
      .limit(500);
    const choque = (otros || []).find(
      (c) =>
        String(c.pin_acceso || "") === hashed ||
        pinsMatch(String(c.pin_acceso || ""), pinRaw),
    );
    if (choque) {
      return Response.json(
        { ok: false, error: `Ese PIN ya lo usa el socio «${choque.nombre}».` },
        { status: 409 },
      );
    }

    const { error } = await sb
      .from("clientes_maquinas")
      .update({ pin_acceso: hashed, updated_at: new Date().toISOString() })
      .eq("id", clienteId);
    if (error) {
      if (String(error.message || "").toLowerCase().includes("pin_acceso")) {
        return Response.json(
          {
            ok: false,
            error:
              "Falta la columna pin_acceso. Ejecuta supabase/fix_clientes_maquinas_pin.sql en Supabase.",
          },
          { status: 500 },
        );
      }
      return Response.json({ ok: false, error: error.message }, { status: 500 });
    }
    return Response.json({ ok: true, tiene_pin_acceso: true });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Error socio PIN.",
      },
      { status: 500 },
    );
  }
}
