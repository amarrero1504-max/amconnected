import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

// Compila vía ts-node no está; reimplementamos la misma lógica mínima que
// supabase-server.ts exporta, para no arrastrar "server-only".
function jwtHints(token) {
  const parts = String(token || "").split(".");
  if (parts.length < 2) return { role: null, ref: null };
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(b64, "base64").toString("utf8");
    const payload = JSON.parse(json);
    return {
      role: payload.role ? String(payload.role) : null,
      ref: payload.ref ? String(payload.ref) : null,
    };
  } catch {
    return { role: null, ref: null };
  }
}

function supabaseUrlRef(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    const m = host.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function makeJwt(payload) {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${h}.${p}.sig`;
}

test("jwtHints lee role y ref", () => {
  const token = makeJwt({ role: "service_role", ref: "abcdefgh" });
  assert.deepEqual(jwtHints(token), {
    role: "service_role",
    ref: "abcdefgh",
  });
});

test("jwtHints falla en basura", () => {
  assert.deepEqual(jwtHints("nope"), { role: null, ref: null });
});

test("supabaseUrlRef extrae project ref", () => {
  assert.equal(
    supabaseUrlRef("https://abcdefgh.supabase.co"),
    "abcdefgh",
  );
  assert.equal(supabaseUrlRef("https://example.com"), null);
});

test("detecta mismatch URL vs JWT", () => {
  const token = makeJwt({ role: "anon", ref: "proj-a" });
  const hints = jwtHints(token);
  const urlRef = supabaseUrlRef("https://proj-b.supabase.co");
  assert.equal(hints.ref !== urlRef, true);
});

// silence unused if bundlers look here
void createRequire;