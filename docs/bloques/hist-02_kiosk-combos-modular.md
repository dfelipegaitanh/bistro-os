# Hist-02 — Kiosko: Combos por Unidad, Order Drawer y Refactor Modular

- **Rama:** `main`
- **Serie:** Documentación histórica (commits en `main` previos a la rama `innovations`)
- **Rango cubierto:** `d9dce98` → `129ce13` (5 commits clave documentados a nivel código)

---

## 1. Visión global del bloque

Este bloque recorre la evolución del Kiosko desde un catálogo simple hasta una aplicación modular con lógica de dominio desacoplada:

1. **Contratos obligatorios (`d9dce98`):** exige `customer_name` no vacío tanto en la UI como en `POST /api/orders` para llamar turnos sin ambigüedad.
2. **Catálogo vivo (`65dd419`):** introduce el evento SSE `CATALOG_UPDATED` emitido cuando `/api/db/query` muta registros en BD.
3. **Bundling y personalización (`a6c5f11` + `eb58e9b`):** implementa el Order Drawer con exclusiones, extras, swaps de acompañamientos/bebidas, descuento de `$1.50 CAD` en servidor y slots independientes de combo por cada unidad (incluyendo `salchipapas`).
4. **Arquitectura modular (`129ce13`):** rompe el monolito de ~1.300 líneas en 3 capas ([`lib/kiosk/cart.ts`](../../lib/kiosk/cart.ts), `useKioskCart.ts` y 6 componentes bajo `_components/`).

---

## 2. Cómo se conectan los commits entre sí

```mermaid
flowchart LR
    NAME["d9dce98\ncustomer_name obligatorio"] --> LIVE["65dd419\nCATALOG_UPDATED +\nupsell 1-tap"]
    LIVE --> DRAWER["a6c5f11\nOrder Drawer +\ndescuento $1.50 CAD"]
    DRAWER --> SLOTS["eb58e9b\nSlots por unidad +\nsalchipapas + replicación"]
    SLOTS --> MODULAR["129ce13\nRefactor modular:\ncart.ts + useKioskCart + 6 UI"]
```

- Cada iteración agregó capacidad funcional en `app/kiosko/page.tsx` hasta volver evidente la necesidad de separar dominio puro (`cart.ts`), estado (`useKioskCart`) y presentación (`_components/*`) en `129ce13`.
- Esa separación en [`lib/kiosk/cart.ts`](../../lib/kiosk/cart.ts) fue exactamente la que permitió luego agregar pruebas unitarias puras y persistencia de `modifiers`/`combo_children` en `ba25584` e `innovations`.

---

## 3. Tabla de commits del bloque

### Commits documentados (código sustancial)

| Hash | Fecha | Resumen | Documentación |
| :--- | :--- | :--- | :--- |
| `d9dce98` | `2026-11-06_21-43` | Hace obligatorio `customer_name` en UI, `CreateOrderRequest` y `POST /api/orders`. | [2026-11-06_21-43_d9dce98.md](../commits/2026-11-06_21-43_d9dce98.md) |
| `65dd419` | `2026-11-08_14-19` | Añade evento `CATALOG_UPDATED`, recarga del catálogo y upsell 1-tap. | [2026-11-08_14-19_65dd419.md](../commits/2026-11-08_14-19_65dd419.md) |
| `a6c5f11` | `2026-11-08_20-14` | Implementa Order Drawer, combos padre-hijo, swaps, `not-found.tsx` y cálculo de descuento en servidor. | [2026-11-08_20-14_a6c5f11.md](../commits/2026-11-08_20-14_a6c5f11.md) |
| `eb58e9b` | `2026-11-09_14-42` | Habilita combos en `salchipapas` y slots independientes por unidad con replicación. | [2026-11-09_14-42_eb58e9b.md](../commits/2026-11-09_14-42_eb58e9b.md) |
| `129ce13` | `2026-11-24_13-04` | Descompone el monolito en [`lib/kiosk/cart.ts`](../../lib/kiosk/cart.ts), `useKioskCart.ts` y 6 componentes UI. | [2026-11-24_13-04_129ce13.md](../commits/2026-11-24_13-04_129ce13.md) |

### Commits históricos menores omitidos como archivo individual
- `36c0547` y `f6b5d44` (`2026-11-06`): ajustes visuales de badge CAD y relación de aspecto `4:3` en `ProductCard`.
- `1dbbb77`, `46ab6f9`, `7a034b1`, `1343511`, `3856efe`, `070607f` (`2026-11-06` a `2026-11-24`): integración de fotografías `.jpeg` del menú en [`public/images/`](../../public/images/) y rutas en `seed.sql`/`seed.ts`.
- `c8a7dcb` (`2026-11-08`): alta de 15 recetas en el seed de catálogo.
- `a95972d`, `a4b3ef7`, `244121b` (`2026-11-24`): regla de auditoría de arquitectura y documentación inicial en [`README.md`](../../README.md).

---

## 4. Tests y verificación

- Al cierre de `129ce13`, la verificación fue de compilación TypeScript y pruebas manuales en `/kiosko`. La cobertura automatizada sobre [`lib/kiosk/cart.ts`](../../lib/kiosk/cart.ts) llegó después en [`tests/kiosk-cart.test.ts`](../../tests/kiosk-cart.test.ts) (Bloque 1 de `innovations`).

---

## 5. Estado general al cierre

- Kiosko desacoplado en dominio puro + hook + componentes pequeños, listo para el renombrado a `/kiosk` (`db002a2`), la persistencia de combos/modificadores (`ba25584`) y la evolución posterior en `innovations`.
