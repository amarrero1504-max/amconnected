import "server-only";

import { randomInt } from "node:crypto";
import { ensureSchema, sql, withTransaction } from "@/lib/db";
import { hashPin } from "@/lib/pin";
import { assertSetupAuthorized } from "@/lib/setup-auth";

export type ResetPinResult = {
  empresa: string;
  cajero: string;
  pin: string;
  rol: string;
};

const DEFAULT_ADMIN_PIN = "3622";

/** Regenera el PIN del admin principal (preferido) o del cajero. Exige SETUP_SECRET. */
export async function resetEmpresaPin(input: {
  empresaSlug: string;
  setupSecret: string;
  /** Si se indica, usa este PIN (p. ej. 3622). Si no, genera uno o usa el default de admin. */
  pin?: string;
  /** Preferir admin (dueño de la empresa). */
  preferAdmin?: boolean;
}): Promise<ResetPinResult> {
  await assertSetupAuthorized(input.setupSecret);
  await ensureSchema();

  const slug = input.empresaSlug.trim();
  if (!slug) {
    throw new Error("Elige una empresa.");
  }

  const empresas = await sql<{ id: string; nombre: string }>(
    `select id, nombre from empresas where slug = $1 and activa = true limit 1`,
    [slug],
  );
  const empresa = empresas[0];
  if (!empresa) {
    throw new Error("Empresa no encontrada.");
  }

  // Preferir administrador principal de la empresa; si no hay, el primer cajero.
  const preferAdmin = input.preferAdmin !== false;
  let target: { id: string; nombre: string; rol: string } | null = null;

  if (preferAdmin) {
    const admins = await sql<{ id: string; nombre: string; rol: string }>(
      `select id, nombre, rol from usuarios
       where empresa_id = $1 and activo = true and rol = 'admin'
       order by nombre
       limit 1`,
      [empresa.id],
    );
    if (admins[0]) target = admins[0];
  }

  if (!target) {
    const cajeros = await sql<{ id: string; nombre: string; rol: string }>(
      `select id, nombre, rol from usuarios
       where empresa_id = $1 and activo = true and rol = 'cajero'
       order by nombre
       limit 1`,
      [empresa.id],
    );
    if (cajeros[0]) target = cajeros[0];
  }

  if (!target) {
    throw new Error("No hay usuario activo en esa empresa.");
  }

  const requested = String(input.pin || "").trim();
  let pin: string;
  if (requested) {
    if (!/^\d{3,12}$/.test(requested)) {
      throw new Error("El PIN debe ser numérico (3 a 12 dígitos).");
    }
    pin = requested;
  } else if (target.rol === "admin") {
    pin = DEFAULT_ADMIN_PIN;
  } else {
    pin = String(randomInt(100000, 999999));
  }

  const pinHash = await hashPin(pin);

  await withTransaction(async (query) => {
    const updated = await query<{ id: string }>(
      `update usuarios
       set pin_hash = $3
       where id = $1 and empresa_id = $2 and activo = true
       returning id`,
      [target!.id, empresa.id, pinHash],
    );
    if (!updated[0]) {
      throw new Error("No se pudo actualizar el PIN.");
    }
  });

  return {
    empresa: empresa.nombre,
    cajero: target.nombre,
    pin,
    rol: target.rol,
  };
}

/** Fija el PIN del admin de una empresa (p. ej. 3622). */
export async function setAdminPinEmpresa(input: {
  empresaSlug: string;
  setupSecret: string;
  pin?: string;
}): Promise<ResetPinResult> {
  return resetEmpresaPin({
    empresaSlug: input.empresaSlug,
    setupSecret: input.setupSecret,
    pin: input.pin || DEFAULT_ADMIN_PIN,
    preferAdmin: true,
  });
}
