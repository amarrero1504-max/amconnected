# POS multi-empresas

Punto de venta **multi-tenant**. Cada empresa es un silo: catálogo, usuarios, stock y ventas van con `empresa_id`.

## Prueba rápida

Tras el despliegue, si la base está vacía, migrate carga dos empresas de prueba
(Abarrotes Norte y Mini Market Sur). Los PIN de prueba te los pasa el agente
en el chat; **no** se muestran en la UI publicada.

Mismo código `750001` con precio/stock distintos en cada una. Las ventas no se cruzan.

## Secretos

- `SESSION_PASSWORD` — ≥32 caracteres (obligatorio con `DATABASE_URL`)

## Desarrollo local

```bash
npm install
npm test
npm run dev   # ALLOW_DEMO_SEED=1
```

## Próximo

Paquetes y suscripciones para vender el POS a otras empresas.
