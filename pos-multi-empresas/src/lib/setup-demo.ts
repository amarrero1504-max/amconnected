import "server-only";

import { randomInt } from "node:crypto";
import { sql, withTransaction } from "./db";
import { hashPin } from "./pin";

export type CreatedDemo = {
  norte: { empresa: string; cajero: string; pin: string };
  sur: { empresa: string; cajero: string; pin: string };
};

/** Crea dos empresas de prueba con PIN aleatorios. Solo si la base está vacía. */
export async function createDemoEmpresas(): Promise<CreatedDemo> {
  const existing = await sql<{ c: number }>(
    "select count(*)::int as c from empresas",
  );
  if ((existing[0]?.c ?? 0) > 0) {
    throw new Error("Ya hay empresas. El setup de prueba solo corre una vez.");
  }

  const pinNorte = String(randomInt(100000, 999999));
  const pinSur = String(randomInt(100000, 999999));
  const hashNorte = await hashPin(pinNorte);
  const hashSur = await hashPin(pinSur);

  await withTransaction(async (query) => {
    await query(
      `insert into empresas (id, slug, nombre) values
        ('11111111-1111-1111-1111-111111111111', 'norte', 'Abarrotes Norte'),
        ('22222222-2222-2222-2222-222222222222', 'sur', 'Mini Market Sur')`,
    );
    await query(
      `insert into sucursales (id, empresa_id, codigo, nombre) values
        ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'N1', 'Norte Centro'),
        ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'S1', 'Sur Plaza')`,
    );
    await query(
      `insert into usuarios (id, empresa_id, sucursal_id, nombre, pin_hash, rol) values
        ('a1111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana', $1, 'cajero'),
        ('b2222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Luis', $2, 'cajero')`,
      [hashNorte, hashSur],
    );
    await query(
      `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
        ('11111111-1111-1111-1111-111111111111', '750001', 'Coca-Cola 600ml', 1800, 40),
        ('11111111-1111-1111-1111-111111111111', '750002', 'Sabritas Original', 2200, 25),
        ('22222222-2222-2222-2222-222222222222', '750001', 'Coca-Cola 600ml', 2000, 12),
        ('22222222-2222-2222-2222-222222222222', '750003', 'Agua 1L', 1200, 30)`,
    );
  });

  return {
    norte: { empresa: "Abarrotes Norte", cajero: "Ana", pin: pinNorte },
    sur: { empresa: "Mini Market Sur", cajero: "Luis", pin: pinSur },
  };
}
