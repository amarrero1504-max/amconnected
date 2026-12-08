import {
  getSupabaseServer,
  jwtHints,
  supabaseUrlRef,
} from "@/lib/supabase-server";
import { mensajeErrorSupabase } from "@/lib/supabase-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Diagnóstico de secretos Supabase del host (sin filtrar keys).
 * Útil cuando el login responde «Invalid API key».
 */
export async function GET() {
  try {
    const url = (
      process.env.SUPABASE_URL?.trim() ||
      process.env.VITE_SUPABASE_URL?.trim() ||
      ""
    ).replace(/\/+$/, "");
    const service = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "")
      .trim()
      .replace(/^['"]|['"]$/g, "");
    const anon = String(
      process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "",
    )
      .trim()
      .replace(/^['"]|['"]$/g, "");

    const meta = {
      ok: false as boolean,
      hasUrl: Boolean(url),
      urlHost: "",
      hasServiceRole: Boolean(service),
      hasAnon: Boolean(anon),
      serviceLooksJwt: service.startsWith("eyJ"),
      anonLooksJwt: anon.startsWith("eyJ"),
      serviceRoleClaim: jwtHints(service).role,
      anonRoleClaim: jwtHints(anon).role,
      serviceJwtRef: jwtHints(service).ref,
      anonJwtRef: jwtHints(anon).ref,
      urlProjectRef: supabaseUrlRef(url),
      serviceLen: service.length,
      anonLen: anon.length,
      sameKeyByMistake: Boolean(service && anon && service === anon),
      refMismatch: false as boolean,
      probe: null as null | { ok: boolean; error?: string },
    };
    const urlRef = meta.urlProjectRef;
    const serviceRef = meta.serviceJwtRef;
    const anonRef = meta.anonJwtRef;
    meta.refMismatch = Boolean(
      (urlRef && serviceRef && urlRef !== serviceRef) ||
        (urlRef && anonRef && urlRef !== anonRef) ||
        (serviceRef && anonRef && serviceRef !== anonRef),
    );
    try {
      meta.urlHost = url ? new URL(url).host : "";
    } catch {
      meta.urlHost = "URL inválida";
    }

    if (!url || !service) {
      meta.probe = {
        ok: false,
        error: !url
          ? "Falta SUPABASE_URL"
          : "Falta SUPABASE_SERVICE_ROLE_KEY",
      };
      return Response.json(meta, { status: 503 });
    }

    if (meta.refMismatch) {
      meta.probe = {
        ok: false,
        error:
          "SUPABASE_URL y las keys no son del mismo proyecto. " +
          `URL=${meta.urlProjectRef || "?"}, service_role=${meta.serviceJwtRef || "?"}, anon=${meta.anonJwtRef || "?"}. ` +
          "En Supabase → Settings → API copia las tres del mismo proyecto.",
      };
      return Response.json(meta, { status: 503 });
    }

    const sb = getSupabaseServer();
    const { error } = await sb.from("usuarios").select("id").limit(1);
    if (error) {
      meta.probe = { ok: false, error: mensajeErrorSupabase(error) };
      return Response.json(meta, { status: 503 });
    }
    meta.ok = true;
    meta.probe = { ok: true };
    return Response.json(meta, {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return Response.json(
      {
        ok: false,
        probe: { ok: false, error: mensajeErrorSupabase(error) },
      },
      { status: 500 },
    );
  }
}
