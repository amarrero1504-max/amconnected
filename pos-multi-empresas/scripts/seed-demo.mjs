import { randomBytes, scryptSync } from "node:crypto";

/** Credenciales de prueba (solo para validar el POS). No se muestran en la UI publicada. */
export const DEMO = {
  nortePin: "482913",
  surPin: "739104",
};

function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

/**
 * Si no hay empresas, crea dos cadenas de prueba aisladas.
 * @param {import('pg').Client | { query: Function }} client
 */
export async function seedDemoIfEmpty(client) {
  const existing = await client.query(
    "select count(*)::int as c from empresas",
  );
  if ((existing.rows?.[0] ?? existing[0])?.c > 0) {
    console.log("seed: ya hay empresas, no se toca");
    return false;
  }

  // Compat: pg Client usa .rows; algunos wrappers no.
  const rowsOf = (result) => result.rows ?? result;

  const pinNorte = hashPin(DEMO.nortePin);
  const pinSur = hashPin(DEMO.surPin);

  await client.query(
    `insert into empresas (id, slug, nombre) values
      ('11111111-1111-1111-1111-111111111111', 'norte', 'Abarrotes Norte'),
      ('22222222-2222-2222-2222-222222222222', 'sur', 'Mini Market Sur')`,
  );

  await client.query(
    `insert into sucursales (id, empresa_id, codigo, nombre) values
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'N1', 'Norte Centro'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'S1', 'Sur Plaza')`,
  );

  await client.query(
    `insert into usuarios (id, empresa_id, sucursal_id, nombre, pin_hash, rol) values
      ('a1111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana', $1, 'cajero'),
      ('b2222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Luis', $2, 'cajero')`,
    [pinNorte, pinSur],
  );

  await client.query(
    `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
      ('11111111-1111-1111-1111-111111111111', '750001', 'Coca-Cola 600ml', 1800, 40),
      ('11111111-1111-1111-1111-111111111111', '750002', 'Sabritas Original', 2200, 25),
      ('22222222-2222-2222-2222-222222222222', '750001', 'Coca-Cola 600ml', 2000, 12),
      ('22222222-2222-2222-2222-222222222222', '750003', 'Agua 1L', 1200, 30)`,
  );

  void rowsOf;
  console.log("seed: empresas de prueba listas (Norte y Sur)");
  return true;
}
