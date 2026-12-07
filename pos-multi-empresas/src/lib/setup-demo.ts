import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { ensureSchema, sql, withTransaction } from "./db";
import { hashPin } from "./pin";

export type CreatedDemo = {
  norte: { empresa: string; cajero: string; pin: string };
  sur: { empresa: string; cajero: string; pin: string };
};

/** Crea dos empresas de prueba con PIN aleatorios. Solo si la base está vacía. */
export async function createDemoEmpresas(): Promise<CreatedDemo> {
  await ensureSchema();

  const existing = await sql<{ c: string | number }>(
    "select count(*)::text as c from empresas",
  );
  if (Number(existing[0]?.c ?? 0) > 0) {
    throw new Error("Ya hay empresas. El setup de prueba solo corre una vez.");
  }

  const pinNorte = String(randomInt(100000, 999999));
  const pinSur = String(randomInt(100000, 999999));
  const hashNorte = await hashPin(pinNorte);
  const hashSur = await hashPin(pinSur);

  const empresaNorte = randomUUID();
  const empresaSur = randomUUID();
  const sucursalNorte = randomUUID();
  const sucursalSur = randomUUID();
  const usuarioNorte = randomUUID();
  const usuarioSur = randomUUID();

  await withTransaction(async (query) => {
    await query(
      `insert into empresas (id, slug, nombre) values
        ($1::uuid, 'norte', 'Abarrotes Norte'),
        ($2::uuid, 'sur', 'Mini Market Sur')`,
      [empresaNorte, empresaSur],
    );
    await query(
      `insert into sucursales (id, empresa_id, codigo, nombre) values
        ($1::uuid, $2::uuid, 'N1', 'Norte Centro'),
        ($3::uuid, $4::uuid, 'S1', 'Sur Plaza')`,
      [sucursalNorte, empresaNorte, sucursalSur, empresaSur],
    );
    await query(
      `insert into usuarios (id, empresa_id, sucursal_id, nombre, pin_hash, rol) values
        ($1::uuid, $2::uuid, $3::uuid, 'Ana', $4, 'cajero'),
        ($5::uuid, $6::uuid, $7::uuid, 'Luis', $8, 'cajero')`,
      [
        usuarioNorte,
        empresaNorte,
        sucursalNorte,
        hashNorte,
        usuarioSur,
        empresaSur,
        sucursalSur,
        hashSur,
      ],
    );
    await query(
      `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
        ($1::uuid, '750001', 'Coca-Cola 600ml', 1800, 40),
        ($1::uuid, '750002', 'Sabritas Original', 2200, 25),
        ($2::uuid, '750001', 'Coca-Cola 600ml', 2000, 12),
        ($2::uuid, '750003', 'Agua 1L', 1200, 30)`,
      [empresaNorte, empresaSur],
    );

    const plan = await query<{ id: string }>(
      `select id from planes where codigo = 'basico' limit 1`,
    );
    if (plan[0]) {
      const vence = new Date();
      vence.setUTCDate(vence.getUTCDate() + 30);
      await query(
        `insert into suscripciones (empresa_id, plan_id, estado, inicia_en, vence_en) values
          ($1::uuid, $3::uuid, 'activa', now(), $4::timestamptz),
          ($2::uuid, $3::uuid, 'activa', now(), $4::timestamptz)`,
        [empresaNorte, empresaSur, plan[0].id, vence.toISOString()],
      );
    }
  });

  return {
    norte: { empresa: "Abarrotes Norte", cajero: "Ana", pin: pinNorte },
    sur: { empresa: "Mini Market Sur", cajero: "Luis", pin: pinSur },
  };
}
