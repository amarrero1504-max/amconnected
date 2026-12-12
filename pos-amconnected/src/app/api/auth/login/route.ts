import { getSupabaseServer } from "@/lib/supabase-server";
import { resolvePinServer } from "@/lib/resolve-pin";
import { setSession } from "@/lib/session";
import {
  assertPinShape,
  claimLoginAttempt,
  clearLoginFailures,
  loginSourceKey,
  minimalUser,
  noteLoginFailure,
} from "@/lib/rate-limit";
import { mensajeErrorSupabase } from "@/lib/supabase-errors";
import { getEmpresaBySlug } from "@/lib/empresas";
import {
  assertUsuarioPuedeOperar,
  getTenantCookieSlug,
} from "@/lib/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const key = loginSourceKey(request);
  try {
    const body = (await request.json().catch(() => ({}))) as {
      pin?: string;
      sucursalId?: string;
      empresaSlug?: string;
    };
    const pin = String(body.pin ?? "");
    const sucursalId = String(body.sucursalId ?? "MAIN");
    const bodySlug = String(body.empresaSlug ?? "")
      .trim()
      .toLowerCase();
    const cookieSlug = (await getTenantCookieSlug()) || "";
    const empresaSlug = bodySlug || cookieSlug || "";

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

    let empresaFilterId: string | null = null;
    let empresaMeta: { id: string; slug: string; nombre: string } | null =
      null;
    if (empresaSlug) {
      const empresa = await getEmpresaBySlug(empresaSlug);
      if (!empresa) {
        noteLoginFailure(key);
        return Response.json(
          { ok: false, error: "Empresa no encontrada o inactiva." },
          { status: 401 },
        );
      }
      try {
        await assertUsuarioPuedeOperar(empresa.id);
      } catch (error) {
        noteLoginFailure(key);
        return Response.json(
          {
            ok: false,
            error:
              error instanceof Error
                ? error.message
                : "Suscripción no vigente.",
          },
          { status: 403 },
        );
      }
      empresaFilterId = empresa.id;
      empresaMeta = empresa;
    }

    const sb = getSupabaseServer();
    const { user, error } = await resolvePinServer(sb, pin, sucursalId, {
      empresaId: empresaFilterId,
    });
    if (error || !user) {
      noteLoginFailure(key);
      return Response.json(
        { ok: false, error: error || "PIN incorrecto." },
        { status: 401 },
      );
    }

    const userEmpresaId = user.empresa_id
      ? String(user.empresa_id)
      : empresaFilterId;
    if (userEmpresaId) {
      try {
        await assertUsuarioPuedeOperar(userEmpresaId);
      } catch (subErr) {
        noteLoginFailure(key);
        return Response.json(
          {
            ok: false,
            error:
              subErr instanceof Error
                ? subErr.message
                : "Suscripción no vigente.",
          },
          { status: 403 },
        );
      }
      if (!empresaMeta && userEmpresaId) {
        const sbEmp = getSupabaseServer();
        const { data: emp } = await sbEmp
          .from("amc_empresas")
          .select("id, slug, nombre")
          .eq("id", userEmpresaId)
          .maybeSingle();
        if (emp) {
          empresaMeta = {
            id: String(emp.id),
            slug: String(emp.slug),
            nombre: String(emp.nombre),
          };
        }
      }
    }

    clearLoginFailures(key);
    const esAdminPrincipal = user.es_admin_principal === true;
    await setSession({
      userId: String(user.id),
      nombre: String(user.nombre || ""),
      rol: String(user.rol || ""),
      sucursalId: user.sucursal_id ? String(user.sucursal_id) : null,
      esAdminPrincipal: Boolean(esAdminPrincipal),
      empresaId: empresaMeta?.id || userEmpresaId || null,
      empresaSlug: empresaMeta?.slug || null,
      empresaNombre: empresaMeta?.nombre || null,
    });
    return Response.json(
      {
        ok: true,
        user: {
          ...minimalUser(user as Record<string, unknown>),
          es_admin_principal: Boolean(esAdminPrincipal),
          empresa_id: empresaMeta?.id || userEmpresaId || null,
          empresa_slug: empresaMeta?.slug || null,
          empresa_nombre: empresaMeta?.nombre || null,
        },
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: mensajeErrorSupabase(error) || "No se pudo iniciar sesión.",
      },
      { status: 500 },
    );
  }
}
