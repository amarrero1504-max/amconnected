import "server-only";

import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;

/** Turbopack/Next pueden duplicar el módulo: un solo PGlite en globalThis. */
type GlobalDb = typeof globalThis & {
  __posPglite?: Promise<PGlite>;
  __posDemoSeeded?: boolean;
  __posDemoPins?: { norte: string; sur: string } | null;
};
const g = globalThis as GlobalDb;

type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 10_000,
    });
    return (await pool.query(text, params)).rows as T[];
  }

  g.__posPglite ??= startLocal().catch((error: unknown) => {
    g.__posPglite = undefined;
    throw error;
  });
  const db = await g.__posPglite;
  return (await db.query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql") && !f.includes("rls"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

export async function withTransaction<T>(fn: (query: QueryFn) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({
      connectionString: databaseUrl,
      max: 5,
      connectionTimeoutMillis: 3000,
      idleTimeoutMillis: 10_000,
    });
    const client = await pool.connect();
    try {
      await client.query("begin");
      const query: QueryFn = async (text, params = []) =>
        (await client.query(text, params)).rows as never[];
      const result = await fn(query);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  g.__posPglite ??= startLocal().catch((error: unknown) => {
    g.__posPglite = undefined;
    throw error;
  });
  const db = await g.__posPglite;
  await db.exec("begin");
  try {
    const query: QueryFn = async (text, params = []) =>
      (await db.query(text, params)).rows as never[];
    const result = await fn(query);
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

function demoSeedEnabled(): boolean {
  if (databaseUrl !== "") return false;
  // Sin Postgres: siempre sembrar demo (publicado o local).
  // ALLOW_DEMO_SEED=0 lo apaga a propósito.
  const flag = process.env.ALLOW_DEMO_SEED?.trim();
  if (flag === "0") return false;
  return true;
}

/** Demo en PGlite (sin DATABASE_URL). PINs fijos para que SSR y /api coincidan. */
export async function ensureDemoSeed(): Promise<void> {
  if (g.__posDemoSeeded) return;
  g.__posDemoSeeded = true;

  if (!demoSeedEnabled()) return;

  const { hashPin } = await import("./pin");
  // Fijos en local: el HTML SSR y /api/login comparten los mismos hashes.
  const pinNorte = "246810";
  const pinSur = "135791";
  g.__posDemoPins = { norte: pinNorte, sur: pinSur };
  const hashNorte = await hashPin(pinNorte);
  const hashSur = await hashPin(pinSur);

  const existing = await sql<{ c: number }>(
    "select count(*)::int as c from empresas",
  );
  if ((existing[0]?.c ?? 0) > 0) {
    // Alinea PINs demo aunque el seed ya existía con valores viejos.
    await sql(
      `update usuarios set pin_hash = $1
       where id = 'a1111111-1111-1111-1111-111111111111'`,
      [hashNorte],
    );
    await sql(
      `update usuarios set pin_hash = $1
       where id = 'b2222222-2222-2222-2222-222222222222'`,
      [hashSur],
    );
    return;
  }

  await sql(
    `insert into empresas (id, slug, nombre) values
      ('11111111-1111-1111-1111-111111111111', 'norte', 'Abarrotes Norte'),
      ('22222222-2222-2222-2222-222222222222', 'sur', 'Mini Market Sur')`,
  );
  await sql(
    `insert into sucursales (id, empresa_id, codigo, nombre) values
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'N1', 'Norte Centro'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'S1', 'Sur Plaza')`,
  );
  await sql(
    `insert into usuarios (id, empresa_id, sucursal_id, nombre, pin_hash, rol) values
      ('a1111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ana', $1, 'cajero'),
      ('b2222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Luis', $2, 'cajero')`,
    [hashNorte, hashSur],
  );
  await sql(
    `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
      ('11111111-1111-1111-1111-111111111111', '750001', 'Coca-Cola 600ml', 1800, 40),
      ('11111111-1111-1111-1111-111111111111', '750002', 'Sabritas Original', 2200, 25),
      ('22222222-2222-2222-2222-222222222222', '750001', 'Coca-Cola 600ml', 2000, 12),
      ('22222222-2222-2222-2222-222222222222', '750003', 'Agua 1L', 1200, 30)`,
  );

  const plan = await sql<{ id: string }>(
    `select id from planes where codigo = 'basico' limit 1`,
  );
  if (plan[0]) {
    const vence = new Date();
    vence.setUTCDate(vence.getUTCDate() + 30);
    await sql(
      `insert into suscripciones (empresa_id, plan_id, estado, inicia_en, vence_en) values
        ('11111111-1111-1111-1111-111111111111', $1::uuid, 'activa', now(), $2::timestamptz),
        ('22222222-2222-2222-2222-222222222222', $1::uuid, 'activa', now(), $2::timestamptz)
       on conflict (empresa_id) do nothing`,
      [plan[0].id, vence.toISOString()],
    );
  }
}

export function readDemoPins(): { norte: string; sur: string } | null {
  if (!demoSeedEnabled()) return null;
  return g.__posDemoPins ?? { norte: "246810", sur: "135791" };
}

let schemaReady = false;

/** Asegura tablas si el migrate del build no corrió (p. ej. primer arranque). */
export async function ensureSchema(): Promise<void> {
  if (schemaReady) return;

  if (databaseUrl === "") {
    // PGlite aplica migrations en startLocal.
    await sql("select 1");
    schemaReady = true;
    return;
  }

  pool ??= new pg.Pool({
    connectionString: databaseUrl,
    max: 5,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10_000,
  });
  const client = await pool.connect();
  try {
    try {
      await client.query("set statement_timeout = 4000");
    } catch {
      // poolers pueden ignorarlo
    }
    try {
      await client.query("create extension if not exists pgcrypto");
    } catch {
      // Algunos hosts ya traen gen_random_uuid sin extensión.
    }

    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (
        await client.query<{ name: string }>(
          "select name from schema_migrations",
        )
      ).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => []))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files.filter((f) => !done.has(f))) {
      await client.query("begin");
      try {
        await client.query(await readFile(`migrations/${file}`, "utf8"));
        await client.query(
          "insert into schema_migrations (name) values ($1) on conflict do nothing",
          [file],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
    schemaReady = true;
  } finally {
    client.release();
  }
}
