# POS amconnected

Punto de venta (SPA Vite) detrás de un host **Next.js** con sesión por cookie y APIs `/api/secure/*`.  
El cliente vive en `client/`; el build lo copia a `public/app` y se sirve en `/app/`.

## Requisitos

- Node 20+
- Proyecto Supabase con el schema del POS (histórico 3B / dump operativo)
- Variables de entorno (ver `.env.example`)

### Secretos

| Variable | Uso |
|----------|-----|
| `SESSION_PASSWORD` | ≥32 chars. **Obligatoria en producción.** Sella la cookie y pepera hashes de PIN. |
| `SUPABASE_URL` | URL del proyecto |
| `SUPABASE_SERVICE_ROLE_KEY` | **Obligatoria en producción** (RLS deny-anon en tablas sensibles) |
| `SUPABASE_ANON_KEY` | Pública; la usa el SPA y `/api/public-config` |

## Desarrollo

```bash
cd pos-amconnected
cp .env.example .env.local   # completa URL y keys
npm install
npm run dev                  # http://0.0.0.0:3000 → redirige al SPA
```

Solo el SPA (sin APIs seguras):

```bash
npm --prefix ./client run dev
```

## Build / arranque

```bash
npm run build
npm start
```

## SQL de seguridad (Supabase → SQL Editor)

Aplicar en orden, si aún no están:

1. `supabase/fix_rls_lockdown_sensitive.sql` — usuarios, socios, repartidores, efectivo, notificaciones, turno FH  
2. `supabase/fix_rls_lockdown_money_cubre.sql` — coberturas CT, vales, préstamos, pagarés, fondo  
3. `supabase/fix_rls_lockdown_rh_pin_cubre.sql` — `rh_empleados` (PII) y `pos_pin_cubre_turno`  
4. `supabase/fix_rls_lockdown_cortes_nomina.sql` — cortes, gastos evidencia, nómina, asistencias  

Otros fixes puntuales en `supabase/fix_*.sql` según falte tabla/columna.

Si rotaste `SESSION_PASSWORD` y nadie puede entrar: pon el valor viejo en `SESSION_PASSWORD_LEGACY` (una vez), entra y los hashes se remigran solos.

Tras el lockdown, el browser **no** lee esas tablas con la anon key: pasan por `/api/secure/table` con sesión (o por rutas dedicadas de PIN/cubre/usuarios).  
CT móvil solo puede **SELECT** `pos_cubre_solicitudes` (filtrado a su `ct_rh_id`) y `rh_empleados` tipo `cubre_turno` (sin CURP/RFC/NSS/salario).  
`pos_pin_cubre_turno` **no** entra al proxy genérico: solo `/api/secure/cubre-turno`.

## Pruebas

```bash
npm test
```

Corre un smoke de allowlist del proxy + algunos unit tests del client (Node).

## Qué no está en este repo

- Schema SQL completo (~100 tablas del POS 3B): hace falta el dump / migraciones de la base real.
- Multi-empresa (`empresa_id`, planes): ver carpeta hermana `pos-multi-empresas/`.
- Consola remota de cajas: la app raíz **Vigía** es una demo aparte.
