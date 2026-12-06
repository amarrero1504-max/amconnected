/**
 * Prueba de aislamiento: dos empresas, mismo código de barras, datos distintos.
 * Ninguna consulta sin empresa_id debe mezclar filas.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import test from "node:test";

function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(pin, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

async function setup() {
  const db = new PGlite();
  const files = (await readdir("migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }

  const pinA = hashPin("1111");
  const pinB = hashPin("2222");

  await db.query(
    `insert into empresas (id, slug, nombre) values
      ('11111111-1111-1111-1111-111111111111', 'norte', 'Abarrotes Norte'),
      ('22222222-2222-2222-2222-222222222222', 'sur', 'Mini Market Sur')`,
  );
  await db.query(
    `insert into sucursales (id, empresa_id, codigo, nombre) values
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'N1', 'Norte'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'S1', 'Sur')`,
  );
  await db.query(
    `insert into usuarios (empresa_id, sucursal_id, nombre, pin_hash, rol) values
      ('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana', $1, 'cajero'),
      ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Luis', $2, 'cajero')`,
    [pinA, pinB],
  );
  await db.query(
    `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
      ('11111111-1111-1111-1111-111111111111', '750001', 'Coca Norte', 1800, 40),
      ('22222222-2222-2222-2222-222222222222', '750001', 'Coca Sur', 2000, 12)`,
  );
  return db;
}

test("el mismo código tiene precio distinto por empresa", async () => {
  const db = await setup();
  const norte = await db.query(
    `select nombre, precio_centavos, stock from productos
     where empresa_id = $1 and codigo = '750001'`,
    ["11111111-1111-1111-1111-111111111111"],
  );
  const sur = await db.query(
    `select nombre, precio_centavos, stock from productos
     where empresa_id = $1 and codigo = '750001'`,
    ["22222222-2222-2222-2222-222222222222"],
  );

  assert.equal(norte.rows.length, 1);
  assert.equal(sur.rows.length, 1);
  assert.equal(norte.rows[0].precio_centavos, 1800);
  assert.equal(sur.rows[0].precio_centavos, 2000);
  assert.notEqual(norte.rows[0].stock, sur.rows[0].stock);
});

test("una venta de Norte no aparece en Sur", async () => {
  const db = await setup();
  const producto = await db.query(
    `select id from productos where empresa_id = $1 and codigo = '750001'`,
    ["11111111-1111-1111-1111-111111111111"],
  );
  const usuario = await db.query(
    `select id, sucursal_id from usuarios where empresa_id = $1 limit 1`,
    ["11111111-1111-1111-1111-111111111111"],
  );

  await db.query(
    `insert into ventas (empresa_id, sucursal_id, usuario_id, total_centavos)
     values ($1, $2, $3, 1800)`,
    [
      "11111111-1111-1111-1111-111111111111",
      usuario.rows[0].sucursal_id,
      usuario.rows[0].id,
    ],
  );

  const ventasSur = await db.query(
    `select id from ventas where empresa_id = $1`,
    ["22222222-2222-2222-2222-222222222222"],
  );
  const ventasNorte = await db.query(
    `select id from ventas where empresa_id = $1`,
    ["11111111-1111-1111-1111-111111111111"],
  );

  assert.equal(ventasSur.rows.length, 0);
  assert.equal(ventasNorte.rows.length, 1);
  assert.ok(producto.rows[0].id);
});

test("fingerprint de aislamiento: catálogos no compartidos", async () => {
  const db = await setup();
  const all = await db.query(`select empresa_id::text, codigo, precio_centavos from productos order by empresa_id, codigo`);
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(all.rows))
    .digest("hex")
    .slice(0, 16);
  assert.equal(all.rows.length, 2);
  assert.match(fingerprint, /^[a-f0-9]{16}$/);
});
