import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { ensureSchema, sql, withTransaction } from "./db";
import { hashPin } from "./pin";
import { getSuscripcionEmpresa } from "./suscripciones";

function slugify(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export type CreatedEmpresa = {
  empresaId: string;
  slug: string;
  nombre: string;
  sucursalId: string;
  sucursalCodigo: string;
  adminNombre: string;
  adminPin: string;
  planCodigo: string;
  estado: string;
  venceEn: string;
};

/** Alta de una empresa nueva con plan + sucursal MAIN + admin. */
export async function createEmpresa(input: {
  nombre: string;
  slug?: string;
  planCodigo: string;
  adminNombre?: string;
  sucursalNombre?: string;
  /** PIN del administrador principal. Si no se envía, se genera uno aleatorio. */
  adminPin?: string;
}): Promise<CreatedEmpresa> {
  await ensureSchema();

  const nombre = String(input.nombre || "").trim();
  if (nombre.length < 2 || nombre.length > 80) {
    throw new Error("El nombre de la empresa debe tener entre 2 y 80 caracteres.");
  }

  let slug = slugify(input.slug?.trim() || nombre);
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Slug inválido. Usa letras, números y guiones.");
  }

  const planCodigo = String(input.planCodigo || "").trim();
  const planes = await sql<{
    id: string;
    codigo: string;
    dias_prueba: number;
  }>(
    `select id, codigo, dias_prueba from planes where codigo = $1 and activo = true limit 1`,
    [planCodigo],
  );
  const plan = planes[0];
  if (!plan) throw new Error("Elige un plan válido.");

  const existing = await sql<{ id: string }>(
    `select id from empresas where slug = $1 limit 1`,
    [slug],
  );
  if (existing[0]) {
    slug = `${slug}-${randomInt(100, 999)}`;
  }

  const adminNombre = String(input.adminNombre || "Admin").trim().slice(0, 60) || "Admin";
  const sucursalNombre =
    String(input.sucursalNombre || "MAIN").trim().slice(0, 60) || "MAIN";
  const requestedPin = String(input.adminPin || "").trim();
  let adminPin: string;
  if (requestedPin) {
    if (!/^\d{3,12}$/.test(requestedPin)) {
      throw new Error("El PIN del administrador debe ser numérico (3 a 12 dígitos).");
    }
    adminPin = requestedPin;
  } else {
    adminPin = String(randomInt(100000, 999999));
  }
  const pinHash = await hashPin(adminPin);

  const empresaId = randomUUID();
  const sucursalId = randomUUID();
  const usuarioId = randomUUID();
  const suscripcionId = randomUUID();

  const inicia = new Date();
  const vence = new Date(inicia);
  const dias = Math.max(0, Number(plan.dias_prueba) || 0);
  vence.setUTCDate(vence.getUTCDate() + (dias > 0 ? dias : 30));
  const estado = dias > 0 ? "trial" : "activa";

  await withTransaction(async (query) => {
    await query(
      `insert into empresas (id, slug, nombre) values ($1::uuid, $2, $3)`,
      [empresaId, slug, nombre],
    );
    await query(
      `insert into sucursales (id, empresa_id, codigo, nombre)
       values ($1::uuid, $2::uuid, 'MAIN', $3)`,
      [sucursalId, empresaId, sucursalNombre],
    );
    await query(
      `insert into usuarios (id, empresa_id, sucursal_id, nombre, pin_hash, rol)
       values ($1::uuid, $2::uuid, $3::uuid, $4, $5, 'admin')`,
      [usuarioId, empresaId, sucursalId, adminNombre, pinHash],
    );
    await query(
      `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
        ($1::uuid, '750001', 'Producto ejemplo', 1000, 20)`,
      [empresaId],
    );
    await query(
      `insert into suscripciones
         (id, empresa_id, plan_id, estado, inicia_en, vence_en)
       values ($1::uuid, $2::uuid, $3::uuid, $4, $5::timestamptz, $6::timestamptz)`,
      [
        suscripcionId,
        empresaId,
        plan.id,
        estado,
        inicia.toISOString(),
        vence.toISOString(),
      ],
    );
  });

  const sub = await getSuscripcionEmpresa(empresaId);

  return {
    empresaId,
    slug,
    nombre,
    sucursalId,
    sucursalCodigo: "MAIN",
    adminNombre,
    adminPin,
    planCodigo: plan.codigo,
    estado: sub?.estado ?? estado,
    venceEn: sub?.venceEn ?? vence.toISOString(),
  };
}

export async function listEmpresasAdmin() {
  await ensureSchema();
  const rows = await sql<{
    id: string;
    slug: string;
    nombre: string;
    activa: boolean;
    creada_en: string;
    plan_codigo: string | null;
    plan_nombre: string | null;
    estado: string | null;
    vence_en: string | null;
    sucursales: string | number;
    usuarios: string | number;
  }>(
    `select e.id, e.slug, e.nombre, e.activa, e.creada_en::text,
            p.codigo as plan_codigo, p.nombre as plan_nombre,
            s.estado, s.vence_en::text,
            (select count(*)::text from sucursales su where su.empresa_id = e.id) as sucursales,
            (select count(*)::text from usuarios u where u.empresa_id = e.id) as usuarios
     from empresas e
     left join suscripciones s on s.empresa_id = e.id
     left join planes p on p.id = s.plan_id
     order by e.creada_en desc`,
  );
  return rows.map((r) => ({
    id: String(r.id),
    slug: r.slug,
    nombre: r.nombre,
    activa: Boolean(r.activa),
    creadaEn: r.creada_en,
    planCodigo: r.plan_codigo,
    planNombre: r.plan_nombre,
    estado: r.estado,
    venceEn: r.vence_en,
    sucursales: Number(r.sucursales ?? 0),
    usuarios: Number(r.usuarios ?? 0),
    vigente:
      (r.estado === "trial" || r.estado === "activa") &&
      Boolean(r.vence_en) &&
      new Date(r.vence_en!).getTime() > Date.now(),
  }));
}
