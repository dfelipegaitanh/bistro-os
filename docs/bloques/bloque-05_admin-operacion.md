# Bloque 5 — Panel Operativo `/admin` ("86 / Agotado", Precios y KPIs)

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-05-admin-operacion`
- **Rango de commits de código:** `839cb28` → `43d8cf1` (3 subpuntos atómicos)
- **Verificación al cierre:** `npm test` (`78/78 pass, 0 fail`) y `npx tsc --noEmit` (`0` errores)

---

## 1. Visión global del bloque

El Bloque 5 entrega un **panel operativo de turno en tiempo real (`/admin`)** para gestionar el restaurante sin abrir SQL crudo en `/db`, y soluciona el bug crítico de persistencia que habría borrado las ediciones al reiniciar Node:

1. **Migración persistente `v6` + rangos horarios `America/Bogota` (5.1):** introduce la tabla `_schema_meta` para que `seed.sql` se ejecute únicamente cuando la versión persistida en BD es menor a `CURRENT_SCHEMA_VERSION = 6` (preservando precios y agotados editados desde `/admin` tras reinicios), agrega `orders.served_at` (`COALESCE(served_at, NOW())` al primer despacho), documenta [`scripts/seed.ts`](../../scripts/seed.ts) como reset manual completo, y crea [`lib/utils/timeRange.ts`](../../lib/utils/timeRange.ts) para evitar cortes diarios erróneos a las 7:00 PM COT.
2. **APIs administrativas y KPIs exactos sin doble conteo (5.2):** crea `GET /api/admin/products` (incluyendo agotados), `PATCH /api/admin/products/[id]` (validación estricta + broadcast `CATALOG_UPDATED` por SSE) y `GET /api/admin/metrics?date=YYYY-MM-DD&tz=America/Bogota` usando **dos queries SQL separadas** (`orders` sin `JOIN` para no multiplicar `total_amount`/`combo_discount`, y `order_items JOIN orders` excluyendo `CANCELLED` para el Top 5 platos).
3. **Interfaz operativa `/admin` en vivo (5.3):** construye `AdminMetricsGrid.tsx`, `AdminCatalogPanel.tsx` (buscador sin acentos, filtros por categoría y disponibilidad, toggle táctil grande `Disponible / AGOTADO (86)` y editor inline de `base_price`), [`app/admin/page.tsx`](../../app/admin/page.tsx) suscrito vía SSE a `ORDER_CREATED`, `ORDER_STATUS_CHANGED` y `CATALOG_UPDATED`, y el enlace desde la portada ([`app/page.tsx`](../../app/page.tsx)).

---

## 2. Cómo se conectan los 3 subpuntos entre sí (y con `/kiosk`)

```mermaid
flowchart LR
    S51["5.1 Schema v6 + timeRange.ts\n(_schema_meta, orders.served_at,\nrango America/Bogota)"] --> S52["5.2 APIs /api/admin/*\n(products, PATCH [id], metrics)"]
    S52 --> S53["5.3 UI /admin\n(AdminMetricsGrid + AdminCatalogPanel)"]
    S53 -->|"PATCH is_available / base_price"| S52
    S52 -->|"CATALOG_UPDATED (SSE)"| K["/kiosk en vivo\n(GET /api/menu -> buildComboOptions\n+ reconcileWithCatalog)"]
    K -->|"POST /api/orders -> ORDER_CREATED\n/kitchen -> ORDER_STATUS_CHANGED"| S53
```

- **5.1 asegura la durabilidad y el calendario correcto:** sin `_schema_meta`, cualquier reinicio de `npm run dev` borraría los cambios de `/admin`; sin `served_at` y `getDayUtcRange(..., 'America/Bogota')`, los KPIs nocturnos y el tiempo de despacho serían inexactos.
- **5.2 expone el contrato transaccional y en vivo:** recibe mutaciones validadas desde `/admin`, las guarda en PostgreSQL y emite `CATALOG_UPDATED` para que `/kiosk` retire agotados y actualice precios/combos al instante (conectando directo con los Bloques 1 y 4).
- **5.3 cierra el ciclo visual para el jefe de turno:** ofrece control táctil de los 68 platos y refresca las métricas en vivo cada vez que entra o se despacha un pedido por SSE.

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **5.1** | `839cb28` | `2026-12-27_14-09` | Migración persistente `v6` (`_schema_meta`, `orders.served_at`, guarda `shouldRunCatalogSeed` en [`lib/db/index.ts`](../../lib/db/index.ts), `COALESCE(served_at, NOW())`) y [`lib/utils/timeRange.ts`](../../lib/utils/timeRange.ts) (`America/Bogota`). | [2026-12-27_14-09_839cb28.md](../commits/2026-12-27_14-09_839cb28.md) |
| **5.2** | `7a955d1` | `2026-12-27_14-11` | [`lib/admin/metrics.ts`](../../lib/admin/metrics.ts), queries administrativas en [`lib/db/queries.ts`](../../lib/db/queries.ts) (dos queries separadas sin doble conteo) y endpoints `/api/admin/products`, `PATCH /api/admin/products/[id]` (`CATALOG_UPDATED`) y `/api/admin/metrics`. | [2026-12-27_14-11_7a955d1.md](../commits/2026-12-27_14-11_7a955d1.md) |
| **5.3** | `43d8cf1` | `2026-12-27_14-14` | [`lib/admin/catalog.ts`](../../lib/admin/catalog.ts), `AdminMetricsGrid.tsx`, `AdminCatalogPanel.tsx`, [`app/admin/page.tsx`](../../app/admin/page.tsx) (SSE en vivo + fecha Bogotá) y acceso desde [`app/page.tsx`](../../app/page.tsx). | [2026-12-27_14-14_43d8cf1.md](../commits/2026-12-27_14-14_43d8cf1.md) |

---

## 4. Tests que cubren el bloque

Toda la suite unitaria corre 100% offline con:
```bash
npm test && npx tsc --noEmit
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/admin-migration-timerange.test.ts`](../../tests/admin-migration-timerange.test.ts) *(nuevo en 5.1)* | **6** | Ventana nocturna `America/Bogota` (7 PM–11:59 PM COT), rangos multi-día y cruce de año, rechazo de fechas/zonas inválidas, guarda `shouldRunCatalogSeed` y contratos `v6` en `schema.sql`/`index.ts`/`queries.ts`/[`scripts/seed.ts`](../../scripts/seed.ts). |
| [`tests/admin-metrics.test.ts`](../../tests/admin-metrics.test.ts) *(nuevo en 5.2)* | **6** | Validación estricta de `validateAdminProductPatch`, `normalizeAdminDailyMetrics`, referencia pura `computeAdminDailyMetricsFromSamples` (cero doble conteo en combos de 3 líneas, `served_at` vs fallback `updated_at`, exclusión total de `CANCELLED`) y contratos estáticos de rutas y SQL (sin `CURRENT_DATE`). |
| [`tests/admin-ui.test.ts`](../../tests/admin-ui.test.ts) *(nuevo en 5.3)* | **4** | `computeAdminCatalogStats`, `filterAdminProducts` (búsqueda sin acentos + categoría + disponibilidad), `parsePriceInput`/`formatCad` y existencia/contratos de `/admin`, SSE y enlace en [`app/page.tsx`](../../app/page.tsx). |
| Suites previas (Bloques 1–4 + `recipes.test.ts`) | **62** | Sin regresiones. |

**Total al cierre del Bloque 5:** `78/78` pruebas unitarias pasando (`0` fallos) y `npx tsc --noEmit` con `0` errores.

---

## 5. Estado general del proyecto al cierre

- **Rama `innovations`:** cinco bloques completos, verificados y etiquetados (`bloque-01-precios-idempotencia` → `bloque-05-admin-operacion`).
- **Esquema de BD:** en `CURRENT_SCHEMA_VERSION = 6` con `_schema_meta` y `orders.served_at`, persistente entre reinicios de Node.
- **Próximo bloque en el plan:** **Bloque 6 — Calculadora de Producción por Lote (`/recipes/prep`) y Suite de Tests de Integración aislados (`memory://`)** — [`lib/recipes/prepCalculator.ts`](../../lib/recipes/prepCalculator.ts) (unidades compatibles, sección `"A ojo / Al gusto"`, bases desde `doughs`/`marinades`/`dressings` cubriendo también `sides`/`desserts`/`drinks`), vista imprimible `/recipes/prep` + `RecipesNavbar.tsx`, y `npm run test:integration` + `npm run dev:sandbox` sin tocar `./data/pglite_db`.
