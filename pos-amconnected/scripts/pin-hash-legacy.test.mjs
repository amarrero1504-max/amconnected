/**
 * Smoke estático: rate-limit debe exponer hashPinCandidates / peppers legacy
 * para no tumbar logins tras rotar SESSION_PASSWORD.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("rate-limit soporta peppers legacy y candidatos de hash", () => {
  const src = readFileSync(join(root, "src/lib/rate-limit.ts"), "utf8");
  assert.match(src, /hashPinCandidates/);
  assert.match(src, /SESSION_PASSWORD_LEGACY/);
  assert.match(src, /pos-amconnected-dev-pepper/);
});

test("resolve-pin usa candidatos de hash y reporta errores de RLS", () => {
  const src = readFileSync(join(root, "src/lib/resolve-pin.ts"), "utf8");
  assert.match(src, /hashPinCandidates/);
  assert.match(src, /dbAccessError/);
  assert.match(src, /SERVICE_ROLE/);
});

test("sondas de login no llaman noteLoginFailure en miss", () => {
  for (const rel of [
    "src/app/api/auth/socio-pin/route.ts",
    "src/app/api/auth/cubre-pin-temporal/route.ts",
    "src/app/api/auth/cubre-pin-movil/route.ts",
    "src/app/api/secure/cubre-turno/route.ts",
  ]) {
    const src = readFileSync(join(root, rel), "utf8");
    assert.equal(
      /noteLoginFailure\s*\(/.test(src),
      false,
      `${rel} aún suma fallos en sonda`,
    );
  }
});
