import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { hashPin } from "@/lib/rate-limit";
import { getSupabaseServer } from "@/lib/supabase-server";
import { getSuscripcionEmpresa } from "@/lib/suscripciones";

function slugify(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function schemaHint(error: { message?: string; code?: string } | null): string {
  const msg = String(error?.message || "").toLowerCase();
  if (
    error?.code === "42P01" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("empresa_id") ||
    msg.includes("amc_")
  ) {
    return " Falta aplicar supabase/fix_multiempresa_planes.sql en Supabase.";
  }
  return "";
}

export type CreatedEmpresa = {
  empresaId: string;
  slug: string;
  nombre: string;
  sucursalCodigo: string;
  adminNombre: string;
  adminPin: string;
  planCodigo: string;
  estado: string;
  venceEn: string;
};

/** Alta de empresa + trial/plan + admin principal del POS 3B (sin tocar el SPA). */
export async function createEmpresa(input: {
  nombre: string;
  slug?: string;
  planCodigo: string;
  adminNombre?: string;
  adminPin?: string;
}): Promise<CreatedEmpresa> {
  const sb = getSupabaseServer();

  const nombre = String(input.nombre || "").trim();
  if (nombre.length < 2 || nombre.length > 80) {
    throw new Error("El nombre de la empresa debe tener entre 2 y 80 caracteres.");
  }

  let slug = slugify(input.slug?.trim() || nombre);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Slug inválido. Usa letras, números y guiones.");
  }

  const planCodigo = String(input.planCodigo || "").trim();
  const { data: plan, error: planErr } = await sb
    .from("amc_planes")
    .select("id, codigo, dias_prueba")
    .eq("codigo", planCodigo)
    .eq("activo", true)
    .maybeSingle();
  if (planErr) throw new Error(planErr.message + schemaHint(planErr));
  if (!plan) throw new Error("Elige un plan válido.");

  const { data: existing } = await sb
    .from("amc_empresas")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) {
    slug = `${slug}-${randomInt(100, 999)}`;
  }

  const adminNombre =
    String(input.adminNombre || "Admin").trim().slice(0, 60) || "Admin";
  const requestedPin = String(input.adminPin || "").trim();
  let adminPin: string;
  if (requestedPin) {
    if (!/^\d{3,12}$/.test(requestedPin)) {
      throw new Error(
        "El PIN del administrador debe ser numérico (3 a 12 dígitos).",
      );
    }
    adminPin = requestedPin;
  } else {
    adminPin = String(randomInt(100000, 999999));
  }
  const pinHash = hashPin(adminPin);

  const empresaId = randomUUID();
  const usuarioId = randomUUID();
  const suscripcionId = randomUUID();

  const inicia = new Date();
  const vence = new Date(inicia);
  const dias = Math.max(0, Number(plan.dias_prueba) || 0);
  vence.setUTCDate(vence.getUTCDate() + (dias > 0 ? dias : 30));
  const estado = dias > 0 ? "trial" : "activa";

  const { error: empErr } = await sb.from("amc_empresas").insert({
    id: empresaId,
    slug,
    nombre,
    activa: true,
  });
  if (empErr) throw new Error(empErr.message + schemaHint(empErr));

  const { error: subErr } = await sb.from("amc_suscripciones").insert({
    id: suscripcionId,
    empresa_id: empresaId,
    plan_id: plan.id,
    estado,
    inicia_en: inicia.toISOString(),
    vence_en: vence.toISOString(),
  });
  if (subErr) {
    await sb.from("amc_empresas").delete().eq("id", empresaId);
    throw new Error(subErr.message + schemaHint(subErr));
  }

  const { error: userErr } = await sb.from("usuarios").insert({
    id: usuarioId,
    nombre: adminNombre,
    pin: pinHash,
    rol: "Administrador",
    sucursal_id: "MAIN",
    activo: true,
    es_admin_principal: true,
    empresa_id: empresaId,
  });
  if (userErr) {
    await sb.from("amc_suscripciones").delete().eq("empresa_id", empresaId);
    await sb.from("amc_empresas").delete().eq("id", empresaId);
    throw new Error(userErr.message + schemaHint(userErr));
  }

  const sub = await getSuscripcionEmpresa(empresaId);

  return {
    empresaId,
    slug,
    nombre,
    sucursalCodigo: "MAIN",
    adminNombre,
    adminPin,
    planCodigo: String(plan.codigo),
    estado: sub?.estado ?? estado,
    venceEn: sub?.venceEn ?? vence.toISOString(),
  };
}

export async function listEmpresasAdmin() {
  const sb = getSupabaseServer();
  const { data: empresas, error } = await sb
    .from("amc_empresas")
    .select("id, slug, nombre, activa, creada_en")
    .order("creada_en", { ascending: false });
  if (error) throw new Error(error.message + schemaHint(error));

  const out = [];
  for (const e of empresas || []) {
    const sub = await getSuscripcionEmpresa(String(e.id));
    const { count: usuarios } = await sb
      .from("usuarios")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", e.id);

    out.push({
      id: String(e.id),
      slug: String(e.slug),
      nombre: String(e.nombre),
      activa: Boolean(e.activa),
      creadaEn: String(e.creada_en),
      planCodigo: sub?.planCodigo ?? null,
      planNombre: sub?.planNombre ?? null,
      estado: sub?.estado ?? null,
      venceEn: sub?.venceEn ?? null,
      sucursales: 1,
      usuarios: Number(usuarios ?? 0),
      vigente: Boolean(sub?.vigente),
    });
  }
  return out;
}

export async function getEmpresaBySlug(slug: string) {
  const sb = getSupabaseServer();
  const clean = String(slug || "")
    .trim()
    .toLowerCase();
  if (!clean) return null;
  const { data, error } = await sb
    .from("amc_empresas")
    .select("id, slug, nombre, activa")
    .eq("slug", clean)
    .eq("activa", true)
    .maybeSingle();
  if (error) {
    if (schemaHint(error)) return null;
    throw new Error(error.message + schemaHint(error));
  }
  if (!data) return null;
  return {
    id: String(data.id),
    slug: String(data.slug),
    nombre: String(data.nombre),
    activa: Boolean(data.activa),
  };
}

export async function resetAdminPin(input: {
  empresaSlug: string;
  pin?: string;
}): Promise<{ empresa: string; admin: string; pin: string }> {
  const sb = getSupabaseServer();
  const empresa = await getEmpresaBySlug(input.empresaSlug);
  if (!empresa) throw new Error("Empresa no encontrada.");

  const { data: admins, error } = await sb
    .from("usuarios")
    .select("id, nombre")
    .eq("empresa_id", empresa.id)
    .eq("activo", true)
    .eq("es_admin_principal", true)
    .limit(1);
  if (error) throw new Error(error.message + schemaHint(error));

  let target = admins?.[0];
  if (!target) {
    const { data: fallback, error: fbErr } = await sb
      .from("usuarios")
      .select("id, nombre")
      .eq("empresa_id", empresa.id)
      .eq("activo", true)
      .eq("rol", "Administrador")
      .limit(1);
    if (fbErr) throw new Error(fbErr.message + schemaHint(fbErr));
    target = fallback?.[0];
  }
  if (!target) throw new Error("No hay administrador activo en esa empresa.");

  const requested = String(input.pin || "").trim();
  let pin: string;
  if (requested) {
    if (!/^\d{3,12}$/.test(requested)) {
      throw new Error("El PIN debe ser numérico (3 a 12 dígitos).");
    }
    pin = requested;
  } else {
    pin = String(randomInt(100000, 999999));
  }

  const { error: updErr } = await sb
    .from("usuarios")
    .update({ pin: hashPin(pin) })
    .eq("id", target.id)
    .eq("empresa_id", empresa.id);
  if (updErr) throw new Error(updErr.message + schemaHint(updErr));

  return {
    empresa: empresa.nombre,
    admin: String(target.nombre || "Admin"),
    pin,
  };
}
