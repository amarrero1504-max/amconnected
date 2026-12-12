import "server-only";

import { getSupabaseServer } from "@/lib/supabase-server";

export type EstadoSuscripcion = "trial" | "activa" | "vencida" | "cancelada";

export type SuscripcionVista = {
  empresaId: string;
  planCodigo: string;
  planNombre: string;
  estado: EstadoSuscripcion;
  venceEn: string;
  vigente: boolean;
};

function isVigente(estado: string, venceEn: Date | string): boolean {
  if (estado !== "trial" && estado !== "activa") return false;
  const end = venceEn instanceof Date ? venceEn : new Date(venceEn);
  return Number.isFinite(end.getTime()) && end.getTime() > Date.now();
}

function schemaHint(error: { message?: string; code?: string } | null): string {
  const msg = String(error?.message || "").toLowerCase();
  if (
    error?.code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("amc_")
  ) {
    return " Falta aplicar supabase/fix_multiempresa_planes.sql en Supabase.";
  }
  return "";
}

/** Marca vencidas las que ya pasaron la fecha (sin cron externo). */
export async function syncSuscripcionesVencidas(): Promise<void> {
  const sb = getSupabaseServer();
  const { error } = await sb
    .from("amc_suscripciones")
    .update({ estado: "vencida", actualizada_en: new Date().toISOString() })
    .in("estado", ["trial", "activa"])
    .lte("vence_en", new Date().toISOString());
  if (error) {
    // Tabla ausente: el caller verá el error al leer.
    if (schemaHint(error)) return;
    throw new Error(error.message + schemaHint(error));
  }
}

export async function getSuscripcionEmpresa(
  empresaId: string,
): Promise<SuscripcionVista | null> {
  await syncSuscripcionesVencidas();
  const sb = getSupabaseServer();
  const { data, error } = await sb
    .from("amc_suscripciones")
    .select(
      "empresa_id, estado, vence_en, amc_planes ( codigo, nombre )",
    )
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message + schemaHint(error));
  }
  if (!data) return null;
  const plan = data.amc_planes as
    | { codigo?: string; nombre?: string }
    | { codigo?: string; nombre?: string }[]
    | null;
  const planRow = Array.isArray(plan) ? plan[0] : plan;
  return {
    empresaId: String(data.empresa_id),
    planCodigo: String(planRow?.codigo || ""),
    planNombre: String(planRow?.nombre || ""),
    estado: data.estado as EstadoSuscripcion,
    venceEn: String(data.vence_en),
    vigente: isVigente(String(data.estado), String(data.vence_en)),
  };
}

export async function assertSuscripcionVigente(
  empresaId: string,
): Promise<SuscripcionVista> {
  const sub = await getSuscripcionEmpresa(empresaId);
  if (!sub) {
    throw new Error(
      "Esta empresa no tiene suscripción. Contacta al administrador.",
    );
  }
  if (!sub.vigente) {
    throw new Error(
      `Suscripción ${sub.estado}. Renueva el plan ${sub.planNombre} para seguir operando.`,
    );
  }
  return sub;
}

export async function listPlanes() {
  const sb = getSupabaseServer();
  const { data, error } = await sb
    .from("amc_planes")
    .select(
      "id, codigo, nombre, max_sucursales, max_usuarios, precio_centavos_mes, dias_prueba",
    )
    .eq("activo", true)
    .order("precio_centavos_mes", { ascending: true });
  if (error) throw new Error(error.message + schemaHint(error));
  return data || [];
}

export async function listSuscripciones(): Promise<
  (SuscripcionVista & { empresaSlug: string; empresaNombre: string })[]
> {
  await syncSuscripcionesVencidas();
  const sb = getSupabaseServer();
  const { data, error } = await sb
    .from("amc_suscripciones")
    .select(
      "empresa_id, estado, vence_en, amc_empresas ( slug, nombre ), amc_planes ( codigo, nombre )",
    )
    .order("creada_en", { ascending: false });
  if (error) throw new Error(error.message + schemaHint(error));
  return (data || []).map((row) => {
    const emp = row.amc_empresas as
      | { slug?: string; nombre?: string }
      | { slug?: string; nombre?: string }[]
      | null;
    const plan = row.amc_planes as
      | { codigo?: string; nombre?: string }
      | { codigo?: string; nombre?: string }[]
      | null;
    const empRow = Array.isArray(emp) ? emp[0] : emp;
    const planRow = Array.isArray(plan) ? plan[0] : plan;
    return {
      empresaId: String(row.empresa_id),
      empresaSlug: String(empRow?.slug || ""),
      empresaNombre: String(empRow?.nombre || ""),
      planCodigo: String(planRow?.codigo || ""),
      planNombre: String(planRow?.nombre || ""),
      estado: row.estado as EstadoSuscripcion,
      venceEn: String(row.vence_en),
      vigente: isVigente(String(row.estado), String(row.vence_en)),
    };
  });
}

export async function renovarSuscripcion(input: {
  empresaId: string;
  planCodigo?: string;
  meses?: number;
}): Promise<SuscripcionVista> {
  const sb = getSupabaseServer();
  const meses = Math.min(Math.max(Number(input.meses) || 1, 1), 24);

  const { data: empresa, error: empErr } = await sb
    .from("amc_empresas")
    .select("id")
    .eq("id", input.empresaId)
    .maybeSingle();
  if (empErr) throw new Error(empErr.message + schemaHint(empErr));
  if (!empresa) throw new Error("Empresa no encontrada.");

  let planId: string | undefined;
  if (input.planCodigo?.trim()) {
    const { data: plan, error: planErr } = await sb
      .from("amc_planes")
      .select("id")
      .eq("codigo", input.planCodigo.trim())
      .eq("activo", true)
      .maybeSingle();
    if (planErr) throw new Error(planErr.message + schemaHint(planErr));
    if (!plan) throw new Error("Plan no encontrado.");
    planId = String(plan.id);
  }

  const { data: current, error: curErr } = await sb
    .from("amc_suscripciones")
    .select("id, plan_id, vence_en, estado")
    .eq("empresa_id", input.empresaId)
    .maybeSingle();
  if (curErr) throw new Error(curErr.message + schemaHint(curErr));
  if (!current) throw new Error("La empresa no tiene suscripción.");

  const base =
    current.estado === "activa" || current.estado === "trial"
      ? new Date(
          Math.max(Date.now(), new Date(String(current.vence_en)).getTime()),
        )
      : new Date();
  const vence = new Date(base);
  vence.setUTCMonth(vence.getUTCMonth() + meses);

  const { error: updErr } = await sb
    .from("amc_suscripciones")
    .update({
      plan_id: planId ?? current.plan_id,
      estado: "activa",
      vence_en: vence.toISOString(),
      actualizada_en: new Date().toISOString(),
    })
    .eq("empresa_id", input.empresaId);
  if (updErr) throw new Error(updErr.message + schemaHint(updErr));

  const updated = await getSuscripcionEmpresa(input.empresaId);
  if (!updated) throw new Error("No se pudo renovar.");
  return updated;
}
