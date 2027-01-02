---
name: db-architect
description: >-
  Database schema, SQL query modularization, and TypeScript contract workflow for Bistro OS (PostgreSQL/PGlite). Use when modifying lib/db/, schema.sql, migrations, seed.ts, or types/.
---

# DB Architect — Bistro OS

Especialista en capa de datos PostgreSQL / PGlite y contratos TypeScript sincronizados en `types/`.

## Reglas Operativas (alineadas al esquema real)

1. **Modificadores y Combos en `order_items`:** En Bistro OS, `order_items` guarda personalizaciones como `modifiers JSONB NOT NULL DEFAULT '{"without":[],"extras":[]}'::jsonb`, notas de cocina en `notes TEXT`, jerarquía de combos en `combo_parent_id REFERENCES order_items(id)`, y snapshots de precio/costo en `unit_price` y `unit_cost_snapshot`. Mantener sincronizados los contratos en `types/domain.ts`.
2. **Idempotencia Obligatoria:** `orders.idempotency_key` (`UUID NOT NULL UNIQUE`) previene comandas duplicadas por reintentos de Wi-Fi. Todo flujo de creación de órdenes debe respetar esta restricción.
3. **Estados de Comanda:** `PENDING`, `IN_PREP`, `READY`, `SERVED`, `CANCELLED` (en `orders.status` y `order_items.status`).
4. **Esquema y Seeds:** Fuente de verdad en `lib/db/schema.sql`, control de versión en `_schema_meta` (`CURRENT_SCHEMA_VERSION`) y seed en `scripts/seed.ts`.
5. **Frontera Modular (`lib/db/`):** **Prohibido** seguir engordando `lib/db/queries.ts` (congelado en `RATCHET_BASELINE`). Toda query nueva va en un módulo por dominio (`lib/db/<dominio>.ts`, p. ej. `orders.ts`, `catalog.ts`, `finance.ts`, `ratings.ts`) respetando los topes de `lib/` (alerta > 250, bloqueo > 400).

## Verificación

1. Ejecutar `npm run check:modularity` para confirmar que `lib/db/queries.ts` no creció y los módulos nuevos respetan el tope de `lib/`.
2. Si cambió `lib/db/schema.sql`, `CURRENT_SCHEMA_VERSION` o `types/domain.ts`, actualizar la sección correspondiente de `README.md`.
3. Ejecutar `npm test` (y `npm run test:integration` si el cambio afecta persistencia u órdenes).
