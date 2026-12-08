import { getSupabaseServer } from "@/lib/supabase-server";
import { setSession } from "@/lib/session";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  hashPin,
  loginSourceKey,
  pinsMatch,
} from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function stripSocio(row: Record<string, unknown>) {
  const { pin_acceso: _p, ...rest } = row;
  return {
    ...rest,
    tiene_pin_acceso: Boolean(_p),
  };
}

/**
 * Login Socio 3B por PIN de acceso (hasheado). Rate-limit por IP.
 * No descarga PINs al navegador.
 */
export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as { pin?: string };
    const pin = String(body.pin || "").trim();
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
    const hashed = hashPin(pin);
    // Preferir match por hash; fallback legacy plaintext + upgrade.
    let { data: byHash, error } = await sb
      .from("clientes_maquinas")
      .select(
        "id, slug, nombre, negocio, activo, usuario_id, pin_acceso, sucursal_sintetica",
      )
      .eq("pin_acceso", hashed)
      .eq("activo", true)
      .limit(5);

    if (error) {
      const msg = String(error.message || "").toLowerCase();
      // Sonda de login: no sumar fallo (el PIN de empleado se valida después).
      if (
        msg.includes("clientes_maquinas") ||
        msg.includes("schema cache") ||
        msg.includes("does not exist") ||
        error.code === "42P01" ||
        error.code === "PGRST205"
      ) {
        return Response.json({
          ok: true,
          match: false,
          aviso:
            "Falta la tabla clientes_maquinas. Ejecuta supabase/fix_clientes_maquinas.sql en Supabase.",
        });
      }
      if (msg.includes("pin_acceso")) {
        return Response.json({
          ok: true,
          match: false,
          aviso:
            "Ejecuta supabase/fix_clientes_maquinas_pin.sql en Supabase para habilitar PIN Socio.",
        });
      }
      return Response.json({
        ok: true,
        match: false,
        aviso: error.message || "No se pudo consultar socios.",
      });
    }

    let hit = (byHash || [])[0] as Record<string, unknown> | undefined;

    if (!hit) {
      const { data: candidates, error: e2 } = await sb
        .from("clientes_maquinas")
        .select(
          "id, slug, nombre, negocio, activo, usuario_id, pin_acceso, sucursal_sintetica",
        )
        .eq("activo", true)
        .limit(400);
      if (e2) {
        const msg2 = String(e2.message || "").toLowerCase();
        if (
          msg2.includes("clientes_maquinas") ||
          msg2.includes("schema cache") ||
          msg2.includes("does not exist") ||
          e2.code === "42P01" ||
          e2.code === "PGRST205"
        ) {
          return Response.json({
            ok: true,
            match: false,
            aviso:
              "Falta la tabla clientes_maquinas. Ejecuta supabase/fix_clientes_maquinas.sql en Supabase.",
          });
        }
        // No bloquear login de empleados/admin por un fallo de socios.
        return Response.json({ ok: true, match: false, aviso: e2.message });
      }
      hit = (candidates || []).find((c) =>
        pinsMatch(String((c as { pin_acceso?: string }).pin_acceso || ""), pin),
      ) as Record<string, unknown> | undefined;

      // Migrar plaintext → hash si coincidió.
      if (hit?.id && String(hit.pin_acceso || "") === pin) {
        await sb
          .from("clientes_maquinas")
          .update({ pin_acceso: hashed, updated_at: new Date().toISOString() })
          .eq("id", hit.id);
        hit = { ...hit, pin_acceso: hashed };
      }
    }

    if (!hit) {
      // Sin match de socio ≠ fallo de login; el flujo sigue con empleados.
      return Response.json({ ok: true, match: false, user: null, cliente: null });
    }

    clearLoginFailures(key);
    const cliente = stripSocio(hit);
    // Nunca usar clientes_maquinas.usuario_id como session.userId:
    // getVerifiedSession reescribiría el rol desde usuarios (escalada a admin).
    const socioId = String(hit.id);
    const user = {
      id: `socio-${socioId}`,
      nombre: hit.nombre || "Socio 3B",
      rol: "Cliente",
      sucursal_id: "MAIN",
      activo: true,
      tipo_empleado: "socio_3b",
      socio_3b: true,
      socio_3b_id: socioId,
      excluir_nomina: true,
    };

    await setSession({
      userId: String(user.id),
      nombre: String(user.nombre),
      rol: "Cliente",
      sucursalId: "MAIN",
      esAdminPrincipal: false,
      kind: "socio",
      socioId,
    });

    return Response.json({
      ok: true,
      match: true,
      user,
      cliente,
    });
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
