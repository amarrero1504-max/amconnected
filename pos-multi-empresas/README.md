# POS multi-empresas

> **Nota:** Mientras no exista un repo GitHub dedicado, este código vive en la carpeta `pos-multi-empresas/` de amconnected. **No forma parte de Vigía** ni toca pos3b. Cuando crees el repo vacío, se puede mover sin cambios.

Punto de venta **multi-tenant** desde cero. Cada empresa es un silo: catálogo, usuarios, stock y ventas van con `empresa_id`. **pos3b / Las 3B no se toca**; este repo es independiente.

## Aislamiento

1. **Modelo**: toda tabla de negocio tiene `empresa_id`.
2. **Sesión**: el login elige empresa + PIN; la cookie guarda solo esa empresa.
3. **Data Access Layer** (`src/lib/tenant.ts`): cada consulta exige la empresa de la sesión. No hay listados globales de productos/ventas.
4. **RLS opcional** (`docs/rls-postgres.sql`): refuerzo en Postgres/Supabase.

Demo local con dos cadenas:

| Empresa | Cajero | PIN |
| --- | --- | --- |
| Abarrotes Norte | Ana | `1111` |
| Mini Market Sur | Luis | `2222` |

Ambas tienen el código `750001` con **precio y stock distintos**. En caja solo ves los de tu empresa.

## Desarrollo

```bash
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000).

```bash
npm test          # aislamiento multi-empresa
npm run build     # build + migrate si hay DATABASE_URL
```

Sin `DATABASE_URL` usa **PGlite** en memoria con el seed demo. En hosting con `cursor-app.json` → Postgres propio.

## Stack

- Next.js 16 (App Router)
- Postgres / PGlite
- Sesión cifrada (`iron-session`)
- Server Actions para login y cobro
