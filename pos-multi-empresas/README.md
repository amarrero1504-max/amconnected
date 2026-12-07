# POS multi-empresas

Punto de venta **multi-tenant**. Cada empresa es un silo: catálogo, usuarios, stock y ventas van con `empresa_id`.

## Prueba

1. Abre la app (pantalla de caja: **tienda + PIN**, como POS 3B).
2. Si no hay datos, pulsa **Preparar prueba** (en la nube pide la clave `SETUP_SECRET`).
3. Anota los PIN que aparecen **una sola vez** (se generan al momento; no están en el código).
4. Elige la tienda (o **Fijar tienda en este equipo**), entra con **Entrar con PIN**, cobra; sal; prueba la otra cadena — no debe ver esa venta.
5. Si perdiste un PIN: **Resetear PIN (admin)** + `SETUP_SECRET` (se muestra uno nuevo una sola vez).

## Secretos

- `SESSION_PASSWORD` — ≥32 caracteres (obligatorio con `DATABASE_URL`)
- `SETUP_SECRET` — ≥16 caracteres; autoriza “Preparar prueba” (también en local vía `npm run dev`)

Aislamiento: el DAL exige `empresa_id` de sesión. `docs/rls-postgres.sql` es opcional (Supabase/rol restringido) y requiere `set_config('app.empresa_id', …)` por request.

## Desarrollo local

```bash
npm install
npm test
npm run dev
```

## Próximo

Paquetes y suscripciones para vender el POS a otras empresas.
