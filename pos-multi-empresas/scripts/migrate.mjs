import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL?.trim() ?? "";
const files = (await readdir("migrations").catch(() => []))
  .filter((f) => f.endsWith(".sql"))
  .sort();
if (url === "" || files.length === 0) {
  console.log("migrate: nothing to do");
  process.exit(0);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url,
});
await client.connect();
try {
  await client.query("set lock_timeout = '60s'");
  await client.query("select pg_advisory_lock(7272741)");
  // Defaults de UUID en 001_init.sql (no aplica en PGlite local).
  try {
    await client.query("create extension if not exists pgcrypto");
  } catch {
    console.warn("migrate: pgcrypto no disponible; se usan UUID explícitos en setup");
  }
  await client.query(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set(
    (await client.query("select name from schema_migrations")).rows.map(
      (r) => r.name,
    ),
  );
  for (const file of files.filter((f) => !done.has(f))) {
    await client.query("begin");
    try {
      await client.query(await readFile(`migrations/${file}`, "utf8"));
      await client.query("insert into schema_migrations (name) values ($1)", [
        file,
      ]);
      await client.query("commit");
      console.log(`migrate: applied ${file}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
  // RLS de refuerzo (docs/rls-postgres.sql). El dueño de tabla sigue
  // pudiendo operar el login/setup; el DAL filtra por empresa_id.
  const rlsName = "docs/rls-postgres.sql";
  if (!done.has(rlsName)) {
    await client.query("begin");
    try {
      await client.query(await readFile("docs/rls-postgres.sql", "utf8"));
      await client.query("insert into schema_migrations (name) values ($1)", [
        rlsName,
      ]);
      await client.query("commit");
      console.log(`migrate: applied ${rlsName}`);
    } catch (error) {
      await client.query("rollback");
      console.warn("migrate: RLS no aplicado:", error?.message ?? error);
    }
  }
  // No se siembran PIN ni empresas aquí: eso se hace en la UI de setup
  // con PIN generados al momento (nunca van en el código).
} finally {
  await client.end();
}
