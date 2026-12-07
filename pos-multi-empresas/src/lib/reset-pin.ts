import "server-only";

import { randomInt } from "node:crypto";
import { ensureSchema, sql, withTransaction } from "@/lib/db";
import { hashPin } from "@/lib/pin";
import { assertSetupAuthorized } from "@/lib/setup-auth";

export type ResetPinResult = {
  empresa: string;
  cajero: string;
  pin: string;
};

/** Regenera el PIN del cajero activo de una empresa. Exige SETUP_SECRET. */
export async function resetEmpresaPin(input: {
  empresaSlug: string;
  setupSecret: string;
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

  const usuarios = await sql<{ id: string; nombre: string }>(
    `select id, nombre from usuarios
     where empresa_id = $1 and activo = true and rol = 'cajero'
     order by nombre
     limit 1`,
    [empresa.id],
  );
  const cajero = usuarios[0];
  if (!cajero) {
    throw new Error("No hay cajero activo en esa empresa.");
  }

  const pin = String(randomInt(100000, 999999));
  const pinHash = await hashPin(pin);

  await withTransaction(async (query) => {
    const updated = await query<{ id: string }>(
      `update usuarios
       set pin_hash = $3
       where id = $1 and empresa_id = $2 and activo = true
       returning id`,
      [cajero.id, empresa.id, pinHash],
    );
    if (!updated[0]) {
      throw new Error("No se pudo actualizar el PIN.");
    }
  });

  return {
    empresa: empresa.nombre,
    cajero: cajero.nombre,
    pin,
  };
}
