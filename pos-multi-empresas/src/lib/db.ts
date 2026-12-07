import "server-only";

import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { DEMO_CREDENTIALS } from "./demo-credentials";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let seeded = false;

type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }

  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  const db = await local;
  return (await db.query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}

export async function withTransaction<T>(fn: (query: QueryFn) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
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

  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  const db = await local;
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

/** Seed local (PGlite) o cuando la nube aún no tiene filas y se pide demo. */
export async function ensureDemoSeed(): Promise<void> {
  if (seeded) return;

  if (databaseUrl !== "") {
    // En Postgres publicado el seed lo hace migrate.mjs al desplegar.
    seeded = true;
    return;
  }

  if (process.env.ALLOW_DEMO_SEED?.trim() !== "1") {
    seeded = true;
    return;
  }

  seeded = true;

  const existing = await sql<{ c: number }>(
    "select count(*)::int as c from empresas",
  );
  if ((existing[0]?.c ?? 0) > 0) return;

  const { hashPin } = await import("./pin");
  const pinNorte = await hashPin(DEMO_CREDENTIALS.norte.pin);
  const pinSur = await hashPin(DEMO_CREDENTIALS.sur.pin);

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
    [pinNorte, pinSur],
  );

  await sql(
    `insert into productos (empresa_id, codigo, nombre, precio_centavos, stock) values
      ('11111111-1111-1111-1111-111111111111', '750001', 'Coca-Cola 600ml', 1800, 40),
      ('11111111-1111-1111-1111-111111111111', '750002', 'Sabritas Original', 2200, 25),
      ('22222222-2222-2222-2222-222222222222', '750001', 'Coca-Cola 600ml', 2000, 12),
      ('22222222-2222-2222-2222-222222222222', '750003', 'Agua 1L', 1200, 30)`,
  );
}

/** Pistas de login solo en local; en la app publicada no se muestran. */
export function readDemoPins(): { norte: string; sur: string } | null {
  if (databaseUrl !== "") return null;
  if (process.env.ALLOW_DEMO_SEED?.trim() !== "1") return null;
  return {
    norte: DEMO_CREDENTIALS.norte.pin,
    sur: DEMO_CREDENTIALS.sur.pin,
  };
}
