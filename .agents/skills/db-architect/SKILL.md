---
name: db-architect
description: >-
  Database schema, SQL query modularization, and TypeScript contract workflow for Bistro OS (PostgreSQL/PGlite). Use when modifying lib/db/, schema.sql, migrations, seed.ts, or types/.
---

# DB Architect — Bistro OS

Procedimiento para cambios en capa de datos (`lib/db/`) y contratos (`types/`).

> **Fuente de verdad de tablas, columnas y `CURRENT_SCHEMA_VERSION`:** leer `.agents/brain/domain-truth.md` y `.agents/brain/contracts/orders-kiosk-kds.md` antes de editar (no duplicar el esquema aquí).

## Checklist Operativo

1. **Verificar esquema real** en `lib/db/schema.sql` y `.agents/brain/domain-truth.md` antes de diseñar columnas o migraciones.
2. **Preservar invariantes de órdenes:** `orders.idempotency_key` (`UUID UNIQUE`), recálculo de precios/descuentos en servidor y sincronización exacta con `types/domain.ts`.
3. **Frontera Modular (`lib/db/`):** **Prohibido** engordar `lib/db/queries.ts` (congelado en `RATCHET_BASELINE`). Toda query nueva va en un módulo por dominio (`lib/db/<dominio>.ts`) respetando el tope de `lib/` (alerta > 250, bloqueo > 400).
4. **Control de versión y seed:** si cambia el esquema, revisar `CURRENT_SCHEMA_VERSION` en `lib/db/index.ts` y `scripts/seed.ts`.

## Verificación

1. `npm run check:modularity` (`lib/db/queries.ts` sin crecer; módulos nuevos bajo tope).
2. `npm test` (y `npm run test:integration` si afecta persistencia u órdenes).
3. Sincronizar `.agents/brain/` (`brain-learning-loop`) y la sección afectada de `README.md` si cambió esquema, versión o contratos.
