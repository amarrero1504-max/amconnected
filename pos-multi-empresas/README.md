# POS multi-empresas

Punto de venta **multi-tenant**. Cada empresa es un silo: catálogo, usuarios, stock y ventas van con `empresa_id`. **pos3b / Las 3B no se toca**.

> **Nota:** Mientras no exista un repo GitHub dedicado, este código vive en la carpeta `pos-multi-empresas/` de amconnected. **No forma parte de Vigía**.

## Aislamiento

1. **Modelo**: toda tabla de negocio tiene `empresa_id`.
2. **Sesión**: cookie cifrada con `SESSION_PASSWORD` (≥32 caracteres) en producción.
3. **Data Access Layer**: cada consulta exige la empresa de la sesión y revalida el usuario.
4. **RLS opcional**: `docs/rls-postgres.sql`.

## Secretos

- `SESSION_PASSWORD` — obligatorio con `DATABASE_URL` (publicación).
- `ALLOW_DEMO_SEED=1` — solo desarrollo local; genera PIN aleatorios en memoria (no van en el código).

## Desarrollo

```bash
npm install
npm test
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). Con `ALLOW_DEMO_SEED=1` la pantalla local muestra los PIN generados en esa corrida.

## Stack

- Next.js 16 (App Router)
- Postgres / PGlite
- Sesión cifrada (`iron-session`)
- Server Actions para login y cobro
