# POS multi-empresas

Punto de venta **multi-tenant** con **planes y suscripciones**. Cada empresa es un silo: catálogo, usuarios, stock y ventas van con `empresa_id`. Sin suscripción vigente (trial/activa) no entra a caja.

La pantalla de acceso sigue el flujo del POS 3B: **elige tienda + PIN**, fijar tienda en el equipo, crédito By: A.Marrero.

## Prueba

1. Abre la app (tienda + PIN).
2. Si no hay datos, pulsa **Preparar prueba** (en la nube pide `SETUP_SECRET`).
3. Anota los PIN (solo se muestran una vez).
4. Entra, cobra; sal; prueba la otra cadena — no debe ver esa venta.
5. Si perdiste un PIN: **Resetear PIN (admin)** + `SETUP_SECRET`.

## Crear empresas y suscripciones

1. Entra a `/admin` (enlace en el login) con `SETUP_SECRET`.
2. Elige plan (**Básico**, **Pro**, **Cadena**).
3. Crea la empresa: se genera sucursal `MAIN`, usuario admin y un PIN (solo una vez).
4. La empresa arranca en **trial** según el plan; al vencer se marca **vencida** y deja de aparecer en el login.
5. **Renovar 1 mes** vuelve a dejarla **activa**.

## Secretos

- `SESSION_PASSWORD` — ≥32 caracteres (obligatorio con `DATABASE_URL`)
- `SETUP_SECRET` — ≥16 caracteres; autoriza setup, reset de PIN y panel `/admin`

Aislamiento: el DAL exige `empresa_id` de sesión. `docs/rls-postgres.sql` es opcional.

## Desarrollo local

```bash
npm install
npm test
npm run dev
```
