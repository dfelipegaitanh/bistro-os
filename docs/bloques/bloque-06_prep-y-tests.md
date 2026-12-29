# Bloque 6 — Calculadora de Producción por Lote (`/recipes/prep`) y Suite de Integración Aislada (`memory://`)

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-06-prep-y-tests`
- **Rango de commits de código:** `ecfb768` → `5ff822b` (3 subpuntos atómicos)
- **Verificación al cierre:** `npm test` (`84/84 pass, 0 fail`), `npx tsc --noEmit` (`0` errores) y `npm run test:integration` (`6/6 pass, 0 fail`)

---

## 1. Visión global del bloque

El Bloque 6 entrega dos pilares operativos de cierre: una **calculadora de producción por lote (`/recipes/prep`)** para preparar listas de compras y bases de cocina sin hojas de cálculo manuales, y una **suite de tests de integración HTTP en base de datos efímera (`memory://`)** que valida de punta a punta el backend real sin arriesgar `./data/pglite_db` ni interferir con `next dev` en `:3000`:

1. **Motor puro de cálculo (`prepCalculator.ts`) (6.1):** normaliza y consolida ingredientes compatibles (`g`/`kg -> g`, `ml`/`L -> ml`, `cda`, `cdta`, `taza`, `unidad`), aísla textos cualitativos/compuestos (`"Al gusto"`, `"1 pizca"`) en `unquantifiedIngredients` sin generar `NaN`, deriva bases desde `doughs`/`marinades`/`dressings` (cubriendo `sides`/`desserts` sin `baseId` y manejando `drinks` sin bases fantasma) y exporta texto limpio con `formatPrepListForClipboard`.
2. **Interfaz `/recipes/prep` y `RecipesNavbar` sin ambigüedad (6.2):** añade [`lib/recipes/nav.ts`](../../lib/recipes/nav.ts) (`getRecipesNavState`) para garantizar exclusión mutua entre `Platos`, `Salsas & Bases` y `Prep-List`, y construye `/recipes/prep` con buscador, filtro de categoría, toggle `"Solo seleccionados"`, 3 presets rápidos, 3 paneles claros, botón **Copiar lista de compras** y vista imprimible (`print:`).
3. **Suite de integración HTTP efímera + `dev:sandbox` (6.3):** añade [`scripts/run-integration-tests.mjs`](../../scripts/run-integration-tests.mjs), [`tests/integration/orders.integration.mjs`](../../tests/integration/orders.integration.mjs) (con candado `[SAFETY ABORT]`), `distDir` configurable en [`next.config.mjs`](../../next.config.mjs), entradas en [`.gitignore`](../../.gitignore) y los scripts `test:integration` y `dev:sandbox` en [`package.json`](../../package.json).

---

## 2. Cómo se conectan los 3 subpuntos entre sí (y con los Bloques 1–5)

```mermaid
flowchart LR
    S61["6.1 lib/recipes/prepCalculator.ts\n(unidades, Al gusto, bases,\nformatPrepListForClipboard)"] --> S62["6.2 /recipes/prep + nav.ts\n(presets, 3 paneles, copiar,\nprint:, RecipesNavbar exclusivo)"]
    B15["Bloques 1–5\n(/api/orders, /api/menu,\n/api/admin/*, SSE, v6)"] --> S63["6.3 Suite integración HTTP\n(memory://, :3005, .next-integration,\n7 escenarios + SAFETY ABORT)"]
```

- **6.1 → 6.2:** la lógica matemática vive aislada en [`lib/recipes/prepCalculator.ts`](../../lib/recipes/prepCalculator.ts) (testeable 100% en frío), y la página `/recipes/prep` se limita a orquestar presets, filtros, renderizado de los 3 paneles, copia al portapapeles e impresión.
- **6.3 verifica los Bloques 1–5 de punta a punta:** comprueba por HTTP real contra PGlite en memoria la idempotencia 5×, precios server-side, validaciones de combos/extras, `notes` a 240 chars, transiciones de cocina (`PENDING -> IN_PREP -> READY -> SERVED`, `Undo`, `CANCELLED` terminal), el bloqueo `"86"` de `/admin` y los KPIs `America/Bogota` sin doble conteo de `combo_discount`.

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **6.1** | `ecfb768` | `2026-12-27_19-20` | Motor puro [`lib/recipes/prepCalculator.ts`](../../lib/recipes/prepCalculator.ts) con normalización estricta de unidades, aislamiento de `"Al gusto"`/`"1 pizca"` sin `NaN`, descubrimiento de bases sin `baseId` y `formatPrepListForClipboard`. | [2026-12-27_19-20_ecfb768.md](../commits/2026-12-27_19-20_ecfb768.md) |
| **6.2** | `02a5b16` | `2026-12-27_19-21` | Helper [`lib/recipes/nav.ts`](../../lib/recipes/nav.ts) (`getRecipesNavState`), actualización de `RecipesNavbar.tsx` (`isPrepPage`, `🧮 Prep-List`, `print:hidden`) y pantalla `/recipes/prep` imprimible con presets y copia al portapapeles. | [2026-12-27_19-21_02a5b16.md](../commits/2026-12-27_19-21_02a5b16.md) |
| **6.3** | `5ff822b` | `2026-12-27_19-23` | [`scripts/run-integration-tests.mjs`](../../scripts/run-integration-tests.mjs), [`tests/integration/orders.integration.mjs`](../../tests/integration/orders.integration.mjs) (`[SAFETY ABORT]` + 7 escenarios HTTP en `memory://`), `distDir` en [`next.config.mjs`](../../next.config.mjs), [`.gitignore`](../../.gitignore) y scripts `test:integration` + `dev:sandbox`. | [2026-12-27_19-23_5ff822b.md](../commits/2026-12-27_19-23_5ff822b.md) |

---

## 4. Tests que cubren el bloque

Toda la verificación se corre con:
```bash
npm test && npx tsc --noEmit && npm run test:integration
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/prep-calculator.test.ts`](../../tests/prep-calculator.test.ts) *(nuevo en 6.1)* | **4** | `parseCompatibleAmount` (`kg->g`, `L->ml`, fracciones y rechazo de compuestos), consolidación sin `NaN`, bases en `sides`/`desserts` sin `baseId` + `drinks` con 0 bases, y lote real (20 Bogotanas + 10 Pizzas Doble Pepperoni + 5 Empanaditas). |
| [`tests/prep-ui.test.ts`](../../tests/prep-ui.test.ts) *(nuevo en 6.2)* | **2** | Exclusión mutua de `getRecipesNavState` (`/recipes`, `/recipes/bases`, `/recipes/prep`, query params, `null`/`undefined`) y contratos de [`app/recipes/prep/page.tsx`](../../app/recipes/prep/page.tsx) + `RecipesNavbar.tsx`. |
| Suites unitarias previas (Bloques 1–5 + `recipes.test.ts`) | **78** | Sin regresiones. |
| [`tests/integration/orders.integration.mjs`](../../tests/integration/orders.integration.mjs) *(nuevo en 6.3)* | **6** *(7 escenarios)* | Idempotencia 5×, precios server-side (`$5.50`), rechazo `400` en duplicados/extras cruzados, Combo Criollo (`combo_parent_id`, `combo_discount = 1.5`), `notes` truncadas a 240 chars, transiciones + `Undo` + `CANCELLED` terminal, bloqueo `"86"` y `/api/admin/metrics` en `America/Bogota` sin doble conteo. |

**Total al cierre del Bloque 6:** **`84/84` UTs pasando (`0` fallos)**, **`npx tsc --noEmit` con `0` errores** y **`6/6` tests de integración HTTP pasando (`0` fallos)** sobre BD efímera `memory://`.

---

## 5. Estado general del proyecto al cierre

- **Rama `innovations`:** seis bloques completos, verificados y etiquetados (`bloque-01-precios-idempotencia` → `bloque-06-prep-y-tests`).
- **Aislamiento de BD:** `./data/pglite_db` intacta; pruebas de integración corren en `PGLITE_DATA_DIR=memory://` con `NEXT_DIST_DIR=.next-integration` y limpieza automática en `finally`. Además queda disponible `npm run dev:sandbox` en `:3001` (`data/pglite_sandbox/`).
- **Alcance pendiente:** Bloques 7 y 8 (incluyendo `/mesa/[id]`) quedan explícitamente fuera de esta tanda y listos para arrancarse cuando se indique.
