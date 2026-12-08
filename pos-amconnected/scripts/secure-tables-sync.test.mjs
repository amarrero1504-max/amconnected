/**
 * Smoke: la allowlist del proxy Next y SECURE_TABLES del SPA deben coincidir.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function extractSet(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `No encontré ${marker}`);
  const brace = source.indexOf("[", start);
  const end = source.indexOf("]", brace);
  assert.ok(brace >= 0 && end > brace, `Set mal formado tras ${marker}`);
  const body = source.slice(brace, end + 1);
  const names = [...body.matchAll(/['"]([a-z0-9_]+)['"]/g)].map((m) => m[1]);
  return new Set(names);
}

test("SECURE_TABLES del client = ALLOWED_TABLES del proxy", () => {
  const client = readFileSync(join(root, "client/src/lib/secureTable.js"), "utf8");
  const route = readFileSync(join(root, "src/app/api/secure/table/route.ts"), "utf8");
  const a = extractSet(client, "SECURE_TABLES");
  const b = extractSet(route, "ALLOWED_TABLES");
  assert.deepEqual([...a].sort(), [...b].sort());
});

test("tablas de dinero/cubre/RH están en la allowlist", () => {
  const client = readFileSync(join(root, "client/src/lib/secureTable.js"), "utf8");
  const tables = extractSet(client, "SECURE_TABLES");
  for (const t of [
    "pos_cubre_solicitudes",
    "rh_recontratacion_pins",
    "rh_empleados",
    "prestamos",
    "prestamos_interarea",
    "vales",
    "pagares",
    "fondo_prestamos_mov",
    "cortes_caja",
    "cortes_contabilidad_cierres",
    "cortes_contabilidad_gastos",
    "gastos_evidencia",
    "nomina_periodos",
    "nomina_lineas",
    "asistencias",
  ]) {
    assert.ok(tables.has(t), `falta ${t}`);
  }
  assert.equal(tables.has("pos_pin_cubre_turno"), false, "pin cubre solo vía API dedicada");
});

test("proxy permite lectura CT a coberturas y RH", () => {
  const route = readFileSync(join(root, "src/app/api/secure/table/route.ts"), "utf8");
  assert.match(route, /CT_READ_TABLES/);
  assert.match(route, /pos_cubre_solicitudes/);
  assert.match(route, /rh_empleados/);
  assert.match(route, /stripRhPii/);
});
