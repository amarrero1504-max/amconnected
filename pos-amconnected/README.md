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
| `SETUP_SECRET` | ≥16 chars. Autoriza `/admin` (empresas, planes, reset PIN). |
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
5. `supabase/fix_multiempresa_planes.sql` — `amc_empresas` / planes / suscripciones + `usuarios.empresa_id`  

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

## Multiempresa (host, sin tocar el SPA 3B)

El POS completo (módulos Aba3B) sigue en `/app/`. El host Next añade el control plane:

1. Aplica `supabase/fix_multiempresa_planes.sql` en Supabase (SQL Editor).
2. Define `SETUP_SECRET` (≥16) y entra a `/admin`.
3. Crea empresa + plan → se genera admin con PIN (una sola vez) y portal `/e/{slug}`.
4. `/e/{slug}` fija la empresa en cookie y redirige a `/app/` (SPA intacto).
5. Login con usuarios ligados a `empresa_id` exige suscripción vigente (trial/activa).

Usuarios legacy sin `empresa_id` siguen entrando (modo mono-empresa).

## Qué no está en este repo

- Schema SQL completo (~100 tablas del POS 3B): hace falta el dump / migraciones de la base real.
- Aislamiento total de inventario/ventas entre empresas en tablas operativas (siguiente fase: RLS por `empresa_id` o proyecto Supabase por cliente). El SPA Aba3B **no se modifica** en este paso.
- Consola remota de cajas: la app raíz **Vigía** es una demo aparte.
