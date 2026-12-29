# Bloque 8 — Módulo Financiero y Rentabilidad (`/finance`)

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-08-finanzas-rentabilidad`
- **Rango de commits de código:** `ac10925` → `4001ed2` (4 subpuntos + 1 fix contable atómico)
- **Verificación al cierre:** `npm test` (`106/106 pass, 0 fail`), `npx tsc --noEmit` (`0` errores) y `npm run test:integration` (`8/8 pass, 0 fail`)

---

## 1. Visión global del bloque

El Bloque 8 cierra el roadmap convirtiendo los pedidos y calificaciones de los Bloques 1–7 en un **tablero real de rentabilidad (`/finance`)**, cuidando la exactitud contable desde la base de datos hasta los gráficos:

1. **Schema v8 y snapshot histórico de costos (8.1):** añade `products.unit_cost` (inicial `NULL`, sin fingir margen `100%`), `order_items.unit_cost_snapshot` (congelado al vender en padres e hijos de combo) y la tabla `expenses` con `idx_expenses_date`.
2. **Motor analítico puro (8.2):** centraliza en [`lib/finance/analytics.ts`](../../lib/finance/analytics.ts) la matriz BCG (`star`/`workhorse`/`puzzle`/`dog`/`pending_cost`), el cruce con `avg_rating`, el simulador What-If en memoria, la exportación CSV con BOM y protección contra *formula injection*, y los validadores de costos/gastos/fechas.
3. **APIs REST + fix de prorrateo contable (8.3 + fix):** expone `GET /api/finance/report`, `PATCH /api/finance/costs/[id]` (sin tocar snapshots pasados) y CRUD `/api/finance/expenses`. El fix `0082d56` prorratea `combo_discount` dentro de la CTE `order_totals` para garantizar `grossProfit === netRevenue - cogs`.
4. **Dashboard `/finance` + enlaces + test HTTP #9 (8.4):** entrega 7 subcomponentes modulares en [`app/finance/_components/`](../../app/finance/_components/), suscripción SSE en vivo, enlaces desde `/admin` y `/`, y valida el flujo financiero completo sobre BD efímera `memory://`.

---

## 2. Cómo se conectan los subpuntos entre sí

```mermaid
flowchart LR
    S81["8.1 Schema v8 + costSnapshot.ts\n(unit_cost NULL, snapshot,\nexpenses)"] --> S82["8.2 lib/finance/analytics.ts\n(BCG, What-If, CSV BOM,\nvalidadores)"]
    S82 --> S83["8.3 APIs /api/finance/*\n+ fix 0082d56 prorrateo\ncombo_discount"]
    S83 --> S84["8.4 /finance UI (7 paneles)\n+ enlaces /admin y /\n+ HTTP test #9"]
```

- **8.1 → 8.2:** garantiza datos honestos (`NULL` preservado como `pending_cost`) e inmutables en `order_items.unit_cost_snapshot`.
- **8.2 → 8.3 (incluyendo `0082d56`):** reutiliza validadores y `computeOrderCostedNetRevenue` para mantener cuadrada la fórmula `Ganancia Bruta = Ingresos Netos − COGS` tanto en período actual como anterior.
- **8.3 → 8.4:** alimenta los 7 paneles de `/finance` con datos en vivo vía SSE (`ORDER_CREATED`, `ORDER_STATUS_CHANGED`, `RATING_SUBMITTED`).

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **8.1** | `ac10925` | `2026-12-27_19-40` | Schema v8 (`unit_cost`, `unit_cost_snapshot`, `expenses`), `costSnapshot.ts` preservando `NULL` y snapshot automático en `createOrderAtomic`. | [2026-12-27_19-40_ac10925.md](../commits/2026-12-27_19-40_ac10925.md) |
| **8.2** | `b44d48d` | `2026-12-27_19-41` | Helper puro [`lib/finance/analytics.ts`](../../lib/finance/analytics.ts) (BCG, cruce `★`, What-If, CSV UTF-8 con BOM y anti-formula-injection, validadores). | [2026-12-27_19-41_b44d48d.md](../commits/2026-12-27_19-41_b44d48d.md) |
| **8.3** | `8377f13` | `2026-12-27_19-43` | `getFinanceReport`, `updateProductUnitCost`, CRUD `expenses` y rutas `/api/finance/{report,costs/[id],expenses,expenses/[id]}`. | [2026-12-27_19-43_8377f13.md](../commits/2026-12-27_19-43_8377f13.md) |
| **8.3 fix** | `0082d56` | `2026-12-27_19-44` | Fix contable: prorrateo de `combo_discount` vía CTE `order_totals` y `computeOrderCostedNetRevenue` para cumplir `grossProfit === netRevenue - cogs`. | [2026-12-27_19-44_0082d56.md](../commits/2026-12-27_19-44_0082d56.md) |
| **8.4** | `4001ed2` | `2026-12-27_19-46` | UI `/finance` (7 subcomponentes), enlaces en `/admin` y `/`, y test de integración HTTP #9 en `memory://`. | [2026-12-27_19-46_4001ed2.md](../commits/2026-12-27_19-46_4001ed2.md) |

---

## 4. Tests que cubren el bloque

Toda la verificación se corre con:
```bash
npm test && npx tsc --noEmit && npm run test:integration
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/finance-schema.test.ts`](../../tests/finance-schema.test.ts) *(nuevo en 8.1)* | **3** | DDL v8, tipos de `unit_cost`/`unit_cost_snapshot` y preservación de `NULL`. |
| [`tests/finance-analytics.test.ts`](../../tests/finance-analytics.test.ts) *(nuevo en 8.2)* | **4** | `computeMenuMatrix`, `computeRatingOpportunityHint`, `simulateWhatIf`, `buildCsvExport` (BOM + RFC 4180 + anti-formula-injection) y validadores. |
| [`tests/finance-api.test.ts`](../../tests/finance-api.test.ts) *(nuevo en 8.3 + ampliado en `0082d56`)* | **2** | Validaciones/agregaciones y prorrateo exacto de combo (`grossProfit = $15.00`, cobertura parcial y `0%`). |
| [`tests/finance-ui.test.ts`](../../tests/finance-ui.test.ts) *(nuevo en 8.4)* | **1** | Contratos UI de `/finance` y sus 7 subcomponentes. |
| Suites unitarias previas (Bloques 1–7) | **96** | Sin regresiones ([`tests/ratings.test.ts`](../../tests/ratings.test.ts) ajustado a `>= 7`). |
| [`tests/integration/orders.integration.mjs`](../../tests/integration/orders.integration.mjs) *(ampliado en 8.4)* | **8** *(+1 nuevo)* | Escenario #9: `pending_cost` en `NULL`, inmutabilidad de `unit_cost_snapshot` tras `PATCH /api/finance/costs/[id]`, prorrateo exacto de combo (`grossProfit = $18.00`, `netProfit = $13.00`), exclusión de `CANCELLED` y CRUD `expenses`. |

**Total al cierre del Bloque 8:** **`106/106` UTs pasando (`0` fallos)**, **`npx tsc --noEmit` con `0` errores** y **`8/8` tests de integración HTTP pasando (`0` fallos)** sobre BD efímera `memory://`.

---

## 5. Estado final de los 8 bloques en `innovations`

| Bloque | Etiqueta (`git tag`) | Resultado |
| :---: | :--- | :--- |
| 1 | `bloque-01-precios-idempotencia` | Precios autoritativos server-side e idempotencia robusta. |
| 2 | `bloque-02-kds-pro` | KDS `/kitchen` con historial, reapertura y UX operativa mejorada. |
| 3 | `bloque-03-board-turnos` | Pantalla pública de turnos `/board` en tiempo real vía SSE. |
| 4 | `bloque-04-kiosk-personalizacion` | Personalización avanzada, modificadores y notas en `/kiosk`. |
| 5 | `bloque-05-admin-operacion` | Panel `/admin` con gestión `86`/agotado, precios y métricas diarias `America/Bogota`. |
| 6 | `bloque-06-prep-y-tests` | Calculadora de producción `/recipes/prep` y suite HTTP aislada en `memory://` (`dev:sandbox`). |
| 7 | `bloque-07-encuestas-ranking` | Encuestas `/rate/[token]`, badges `★`, filtro mejor calificados y `AdminRatingsPanel`. |
| 8 | `bloque-08-finanzas-rentabilidad` | Módulo financiero `/finance` (BCG, COGS con snapshot, gastos, What-If y CSV seguro) + [`README.md`](../../README.md) sincronizado. |
