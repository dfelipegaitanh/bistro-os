# Hist-03 — Manual Visual de Recetas, `/recipes/bases`, Pizzas Carnívoras y Tests

- **Rama:** `main`
- **Serie:** Documentación histórica (commits en `main` previos a la rama `innovations`)
- **Rango cubierto:** `e3b33f7` → `19aa438` (7 commits clave documentados a nivel código)

---

## 1. Visión global del bloque

Este bloque histórico documenta la construcción del **Manual Visual de Cocina** y la expansión final del catálogo hasta alcanzar los **68 platos** y **30 bases compartidas** sobre `Schema v5`:

1. **Manual `/recipes` y APIs (`e3b33f7` + `9b3f145`):** diseña [`types/recipes.ts`](../../types/recipes.ts), [`lib/recipes/index.ts`](../../lib/recipes/index.ts), los endpoints `/api/recipes*`, el escalado de porciones, timers por paso y desbloquea [`lib/recipes/data/`](../../lib/recipes/data/) en [`.gitignore`](../../.gitignore).
2. **Bases reutilizables y popovers modernos (`419b97b` + `235187f`):** centraliza `SHARED_BASES`, introduce tarjetas rápidas con `popover="hint"` + `interestfor` y luego separa la biblioteca completa en `/recipes/bases`.
3. **Navegación persistente (`f61eb96`):** sincroniza filtros activos y categoría con los query params de la URL (`buildRecipesQuerySuffix`).
4. **Categoría Pizzas + soporte de masas + tests (`f7fcc1e` + `22a5797`):** agrega las 10 pizzas carnívoras, soporte de `kind: 'masa'`/`doughs` en toda la UI y blinda conteos e invariantes en [`tests/recipes.test.ts`](../../tests/recipes.test.ts).

---

## 2. Cómo se conectan los commits entre sí

```mermaid
flowchart LR
    REC["e3b33f7 + 9b3f145\nManual /recipes +\nlib/recipes/data/*"] --> BASES["419b97b\n15 platos + SHARED_BASES +\nSauceQuickHoverCard"]
    BASES --> ROUTE["235187f\nRuta dedicada\n/recipes/bases"]
    ROUTE --> URL["f61eb96\nFiltros en URL\nbuildRecipesQuerySuffix"]
    URL --> PIZZAS["f7fcc1e\n10 Pizzas + Schema v5 +\nsoporte masa"]
    PIZZAS --> TESTS["22a5797\ntests/recipes.test.ts\n(68 platos / 30 bases)"]
```

- Cada iteración consolidó la estructura de datos tipada en [`lib/recipes/`](../../lib/recipes/) como fuente única de verdad pedagógica, conectada 1:1 con los IDs de [`lib/db/seed.sql`](../../lib/db/seed.sql).
- Sobre esta base nació en `innovations` el puente desde `/kitchen` (`RecipeQuickDrawer` en Bloque 2) y la calculadora de producción por lotes (`/recipes/prep` en Bloque 6).

---

## 3. Tabla de commits del bloque

### Commits documentados (código sustancial)

| Hash | Fecha | Resumen | Documentación |
| :--- | :--- | :--- | :--- |
| `e3b33f7` | `2026-12-23_13-01` | Crea el Manual Visual de Recetas (`/recipes`, `/recipes/[id]`, `/api/recipes*`, [`types/recipes.ts`](../../types/recipes.ts), [`lib/recipes/index.ts`](../../lib/recipes/index.ts) y [`tests/recipes.test.ts`](../../tests/recipes.test.ts)). | [2026-12-23_13-01_e3b33f7.md](../commits/2026-12-23_13-01_e3b33f7.md) |
| `9b3f145` | `2026-12-23_13-01` | Ancla `/data/` en [`.gitignore`](../../.gitignore) y versiona los 7 archivos de `lib/recipes/data/*.ts`. | [2026-12-23_13-01_9b3f145.md](../commits/2026-12-23_13-01_9b3f145.md) |
| `419b97b` | `2026-12-23_15-38` | Añade 15 platos (`Schema v3`), `SHARED_BASES` (24 bases) y `SauceQuickHoverCard` (`popover="hint"` + `interestfor`). | [2026-12-23_15-38_419b97b.md](../commits/2026-12-23_15-38_419b97b.md) |
| `235187f` | `2026-12-23_15-41` | Extrae las salsas, adobos y bases compartidas a la ruta dedicada `/recipes/bases` y actualiza `RecipesNavbar`. | [2026-12-23_15-41_235187f.md](../commits/2026-12-23_15-41_235187f.md) |
| `f61eb96` | `2026-12-23_15-59` | Preserva categoría, dificultad y búsqueda en URL a través de catálogo, detalle y sibling links. | [2026-12-23_15-59_f61eb96.md](../commits/2026-12-23_15-59_f61eb96.md) |
| `f7fcc1e` | `2026-12-23_16-16` | Agrega 10 Pizzas Carnívoras (`Schema v5`), 5 bases nuevas y soporte completo de `masa` (`doughs`) en UI/tipos. | [2026-12-23_16-16_f7fcc1e.md](../commits/2026-12-23_16-16_f7fcc1e.md) |
| `22a5797` | `2026-12-23_16-50` | Actualiza [`tests/recipes.test.ts`](../../tests/recipes.test.ts) para cubrir `68` platos, `30` bases y reglas cero cebolla/piña/veggie en pizzas. | [2026-12-23_16-50_22a5797.md](../commits/2026-12-23_16-50_22a5797.md) |

### Commits históricos menores omitidos como archivo individual
- `872c5f9` (`2026-12-23`): ajuste en `/recipes` para recalcular conteos por categoría según filtros activos.
- `09d97b1` y `ba6d921` (`2026-12-23`): estandarización de corte fino en salchipapas, alta de `salchipapa-bogotana-mixta` y sus `.jpeg`.
- `6951f11` (`2026-12-23`): actualización intermedia de [`tests/recipes.test.ts`](../../tests/recipes.test.ts) a 58 platos / 25 bases (superada por `22a5797`).
- `37b21f2` (`2026-12-23`): carga de los 15 archivos `.jpeg` de pizzas y masas.
- `d54d66e` y `19aa438` (`2026-12-23` y `2026-12-24`): actualización de [`README.md`](../../README.md) y creación de la regla [`.agents/rules/sync_readme.md`](../../.agents/rules/sync_readme.md).

---

## 4. Tests y verificación

- Al cierre de `22a5797`, [`tests/recipes.test.ts`](../../tests/recipes.test.ts) validaba automáticamente la consistencia completa entre [`lib/db/seed.sql`](../../lib/db/seed.sql) (`68` productos), `ALL_RECIPES` (`68` recetas), `ALL_SHARED_BASES` (`30` bases con imágenes verificadas en [`public/`](../../public/)) y las reglas de `pizzas`.

---

## 5. Estado general al cierre

- `main` quedó con **7 categorías, 68 productos, 30 bases**, manual completo en `/recipes` + `/recipes/bases` y `Schema v5` — listo para el desarrollo de los 8 bloques de `innovations`.
