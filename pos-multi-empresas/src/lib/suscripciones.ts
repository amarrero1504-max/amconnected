import "server-only";

import { ensureSchema, sql } from "./db";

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

/** Marca vencidas las que ya pasaron la fecha (sin cron externo). */
export async function syncSuscripcionesVencidas(): Promise<void> {
  await ensureSchema();
  await sql(
    `update suscripciones
     set estado = 'vencida', actualizada_en = now()
     where estado in ('trial', 'activa') and vence_en <= now()`,
  );
}

export async function getSuscripcionEmpresa(
  empresaId: string,
): Promise<SuscripcionVista | null> {
  await syncSuscripcionesVencidas();
  const rows = await sql<{
    empresa_id: string;
    plan_codigo: string;
    plan_nombre: string;
    estado: EstadoSuscripcion;
    vence_en: string;
  }>(
    `select s.empresa_id, p.codigo as plan_codigo, p.nombre as plan_nombre,
            s.estado, s.vence_en::text
     from suscripciones s
     join planes p on p.id = s.plan_id
     where s.empresa_id = $1
     limit 1`,
    [empresaId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    empresaId: String(row.empresa_id),
    planCodigo: row.plan_codigo,
    planNombre: row.plan_nombre,
    estado: row.estado,
    venceEn: row.vence_en,
    vigente: isVigente(row.estado, row.vence_en),
  };
}

export async function assertSuscripcionVigente(
  empresaId: string,
): Promise<SuscripcionVista> {
  const sub = await getSuscripcionEmpresa(empresaId);
  if (!sub) {
    throw new Error("Esta empresa no tiene suscripción. Contacta al administrador.");
  }
  if (!sub.vigente) {
    throw new Error(
      `Suscripción ${sub.estado}. Renueva el plan ${sub.planNombre} para seguir cobrando.`,
    );
  }
  return sub;
}

export async function listSuscripciones(): Promise<
  (SuscripcionVista & {
    empresaSlug: string;
    empresaNombre: string;
  })[]
> {
  await syncSuscripcionesVencidas();
  const rows = await sql<{
    empresa_id: string;
    empresa_slug: string;
    empresa_nombre: string;
    plan_codigo: string;
    plan_nombre: string;
    estado: EstadoSuscripcion;
    vence_en: string;
  }>(
    `select e.id as empresa_id, e.slug as empresa_slug, e.nombre as empresa_nombre,
            p.codigo as plan_codigo, p.nombre as plan_nombre,
            s.estado, s.vence_en::text
     from suscripciones s
     join empresas e on e.id = s.empresa_id
     join planes p on p.id = s.plan_id
     order by e.nombre`,
  );
  return rows.map((row) => ({
    empresaId: String(row.empresa_id),
    empresaSlug: row.empresa_slug,
    empresaNombre: row.empresa_nombre,
    planCodigo: row.plan_codigo,
    planNombre: row.plan_nombre,
    estado: row.estado,
    venceEn: row.vence_en,
    vigente: isVigente(row.estado, row.vence_en),
  }));
}

export async function listPlanes() {
  await ensureSchema();
  return sql<{
    id: string;
    codigo: string;
    nombre: string;
    max_sucursales: number;
    max_usuarios: number;
    precio_centavos_mes: number;
    dias_prueba: number;
  }>(
    `select id, codigo, nombre, max_sucursales, max_usuarios,
            precio_centavos_mes, dias_prueba
     from planes
     where activo = true
     order by precio_centavos_mes`,
  );
}

export async function renovarSuscripcion(input: {
  empresaId: string;
  planCodigo?: string;
  meses?: number;
}): Promise<SuscripcionVista> {
  await ensureSchema();
  const meses = Math.min(Math.max(Number(input.meses) || 1, 1), 24);

  const empresa = await sql<{ id: string }>(
    `select id from empresas where id = $1::uuid limit 1`,
    [input.empresaId],
  );
  if (!empresa[0]) throw new Error("Empresa no encontrada.");

  let planId: string | undefined;
  if (input.planCodigo?.trim()) {
    const planes = await sql<{ id: string }>(
      `select id from planes where codigo = $1 and activo = true limit 1`,
      [input.planCodigo.trim()],
    );
    if (!planes[0]) throw new Error("Plan no encontrado.");
    planId = String(planes[0].id);
  }

  const current = await sql<{
    id: string;
    plan_id: string;
    vence_en: string;
    estado: string;
  }>(
    `select id, plan_id, vence_en::text, estado
     from suscripciones where empresa_id = $1::uuid limit 1`,
    [input.empresaId],
  );
  if (!current[0]) throw new Error("La empresa no tiene suscripción.");

  const base =
    current[0].estado === "activa" || current[0].estado === "trial"
      ? new Date(Math.max(Date.now(), new Date(current[0].vence_en).getTime()))
      : new Date();
  const vence = new Date(base);
  vence.setUTCMonth(vence.getUTCMonth() + meses);

  await sql(
    `update suscripciones
     set plan_id = coalesce($2::uuid, plan_id),
         estado = 'activa',
         vence_en = $3::timestamptz,
         actualizada_en = now()
     where empresa_id = $1::uuid`,
    [input.empresaId, planId ?? null, vence.toISOString()],
  );

  const updated = await getSuscripcionEmpresa(input.empresaId);
  if (!updated) throw new Error("No se pudo renovar.");
  return updated;
}
