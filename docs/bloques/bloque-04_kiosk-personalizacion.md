# Bloque 4 — Personalización Real en `/kiosk`, Pizzas y Persistencia `localStorage`

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-04-kiosk-personalizacion`
- **Rango de commits de código:** `e23195a` → `dc808fc` (4 subpuntos atómicos)
- **Verificación al cierre:** `npm test` (`62/62 pass, 0 fail`) y `npx tsc --noEmit` (`0` errores)

---

## 1. Visión global del bloque

El Bloque 4 convierte el carrito de `/kiosk` en un punto de venta real donde el cliente puede personalizar cada plato exactamente como lo quiere, sin perder su pedido ante una recarga accidental y aprovechando toda la capacidad de `notes` y validación del backend y KDS:

1. **Persistencia resiliente en `localStorage` (4.1):** el carrito completo (`cart`, `itemModifiers`, `itemNotes`, `combosByProduct` y `orderIdempotencyKey`) se serializa bajo `bistro-kiosk-cart:v1` ([`lib/kiosk/cartStorage.ts`](../../lib/kiosk/cartStorage.ts)), tolera JSON corrupto/versión vieja/fallos de cuota, y se reconcilia automáticamente contra `GET /api/menu` tras recargar para actualizar precios y detectar agotados (86).
2. **Notas libres para cocina de punta a punta (4.2):** `<textarea>` compacto de hasta `240` caracteres por ítem en `CartItemCard.tsx` con vista previa ámbar en carrito, persistido en `localStorage`, normalizado en `buildOrderItemsPayload()` (omitido si solo trae espacios) y visible también en `OrderConfirmedModal.tsx` (además de `/kitchen` y `RecipeQuickDrawer`).
3. **Exclusiones curadas para los 68 platos (4.3):** [`lib/kiosk/exclusions.ts`](../../lib/kiosk/exclusions.ts) sustituye las exclusiones genéricas por categoría con listas reales derivadas de `lib/recipes/data/*`, eliminando opciones absurdas (como `"Sin Piña"` en salchipapas sin piña) y garantizando **estrictamente 0 cebolla, 0 piña y 0 vegetales prohibidos** en las 10 pizzas carnívoras.
4. **Extras propios de Pizzas + validación por categoría en UI y Servidor (4.4):** agrega `borde-queso` (`+$3.00`), `extra-pepperoni` (`+$2.50`), `salsa-rosada-extra` (`+$1.00`) y `mantequilla-ajo-borde` (`+$1.00`) exclusivos para `pizzas`, restringe los 3 extras criollos a `burgers`/`dogs`/`salchipapas`, oculta el bloque de extras en bebidas/postres/acompañamientos y rechaza extras cruzados en [`lib/db/queries.ts`](../../lib/db/queries.ts) (`resolveModifiers` / `createOrderAtomic`).

---

## 2. Cómo se conectan los 4 subpuntos entre sí

```mermaid
flowchart TD
    UI["CartItemCard (/kiosk)"] -->|"4.3 getExclusionsForProduct()"| EX["Exclusiones reales\n(68 platos, 0 cebolla/piña en pizzas)"]
    UI -->|"4.4 getExtrasForCategory()"| EXT["Extras por categoría\n(Criollos vs Pizzas; ocultos en bebidas)"]
    UI -->|"4.2 setItemNote (<=240 chars)"| NOT["Notas por ítem\n(itemNotes + preview ámbar)"]
    EX --> ST["4.1 cartStorage.ts\n(bistro-kiosk-cart:v1)"]
    EXT --> ST
    NOT --> ST
    ST -->|"Reload -> hydrate -> reconcileWithCatalog()"| PAY["buildOrderItemsPayload()"]
    PAY -->|"POST /api/orders"| SRV["4.4 Server Validation\n(validateExtrasForCategory + normalizeNotes)"]
    SRV --> MOD["4.2 OrderConfirmedModal\n(muestra without + extras + notes)"]
    SRV --> KDS["/kitchen + RecipeQuickDrawer\n(tacha exclusiones y resalta notes)"]
```

- **4.3 y 4.4 definen qué puede elegir el cliente** dentro de `"⚙️ Personalizar ingredientes"` sin ofrecer opciones imposibles ni absurdas.
- **4.2 añade el canal de texto libre (`notes`)** en la misma tarjeta y cierra el hueco de visualización en `OrderConfirmedModal.tsx`.
- **4.1 guarda y restaura todo ese estado junto al `idempotency_key`** en `bistro-kiosk-cart:v1`, saneando datos huérfanos y reconciliando precios/stock en vivo al volver a cargar.
- **El servidor ([`lib/db/queries.ts`](../../lib/db/queries.ts)) es la autoridad final:** incluso si alguien manipulara `localStorage` para meter `huevo-criollo` en una pizza o `borde-queso` en una limonada, `resolveModifiers(..., categoryId)` lo rechaza con HTTP `400`.

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **4.1** | `e23195a` | `2026-12-27_13-59` | Crea [`lib/kiosk/cartStorage.ts`](../../lib/kiosk/cartStorage.ts) (`bistro-kiosk-cart:v1`), hidratación segura (`hasHydratedStorage`) en `useKioskCart.ts` y reconciliación tras reload en [`app/kiosk/page.tsx`](../../app/kiosk/page.tsx). | [2026-12-27_13-59_e23195a.md](../commits/2026-12-27_13-59_e23195a.md) |
| **4.2** | `972ea23` | `2026-12-27_14-01` | Añade `itemNotes` (máx. 240 chars) en `cart.ts`, `cartStorage.ts`, `useKioskCart.ts`, `<textarea>` + preview en `CartItemCard.tsx` y `item.notes` en `OrderConfirmedModal.tsx`. | [2026-12-27_14-01_972ea23.md](../commits/2026-12-27_14-01_972ea23.md) |
| **4.3** | `a52e16b` | `2026-12-27_14-03` | Crea [`lib/kiosk/exclusions.ts`](../../lib/kiosk/exclusions.ts) con exclusiones curadas para los 68 platos (0 cebolla/piña/veggies en las 10 pizzas) y fallback por categoría en `CartItemCard.tsx`. | [2026-12-27_14-03_a52e16b.md](../commits/2026-12-27_14-03_a52e16b.md) |
| **4.4** | `dc808fc` | `2026-12-27_14-05` | Añade `categories?: string[]` y los 4 extras de pizza en `cart.ts`, oculta extras en categorías sin extras en `CartItemCard.tsx` y valida extras por categoría en [`lib/db/queries.ts`](../../lib/db/queries.ts). | [2026-12-27_14-05_dc808fc.md](../commits/2026-12-27_14-05_dc808fc.md) |

---

## 4. Tests que cubren el bloque

Toda la suite unitaria corre 100% offline con:
```bash
npm test && npx tsc --noEmit
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/kiosk-storage.test.ts`](../../tests/kiosk-storage.test.ts) *(nuevo en 4.1, ampliado en 4.2)* | **3** | Roundtrip completo (`cart`, `itemModifiers`, `itemNotes`, `combosByProduct`, `orderIdempotencyKey`), tolerancia a JSON corrupto/versión vieja/storage ausente o con error, retrocompatibilidad sin `itemNotes`, poda de huérfanos/tope 240 chars y reload + reconciliación contra catálogo actualizado. |
| [`tests/kiosk-exclusions.test.ts`](../../tests/kiosk-exclusions.test.ts) *(nuevo en 4.3)* | **4** | Cobertura exacta de los **68 platos** de `ALL_RECIPES`, regla estricta 0 cebolla/piña/vegetales prohibidos en las **10 pizzas carnívoras**, validación cruzada de exclusiones contra ingredientes reales de las recetas y fallback por categoría/default. |
| [`tests/kiosk-cart.test.ts`](../../tests/kiosk-cart.test.ts) *(ampliado en 4.2 y 4.4)* | **14** *(+3 nuevos)* | Además de los 11 del Bloque 1: `normalizeItemNote` y `buildOrderItemsPayload` con `notes` + presencia de `item.notes` en `OrderConfirmedModal.tsx`, `getExtrasForCategory` para las 7 categorías, `validateExtrasForCategory` (deduplicación + rechazo de extras cruzados) y `computeCartTotals` con extras de pizza. |
| Suites previas (`recipes`, `realtime-client`, `hygiene`, `kitchen-*`, `board-state`) | **41** | Sin regresiones (Bloques 1–3 + 68 recetas/30 bases intactos). |

**Total al cierre del Bloque 4:** `62/62` pruebas unitarias pasando (`0` fallos) y `npx tsc --noEmit` con `0` errores.

---

## 5. Estado general del proyecto al cierre

- **Rama `innovations`:** primera mitad completa del plan ejecutada, verificada y etiquetada (`bloque-01-precios-idempotencia`, `bloque-02-kds-pro`, `bloque-03-board-turnos`, `bloque-04-kiosk-personalizacion`).
- **Experiencia de cliente y cocina lista de extremo a extremo:** `/kiosk` (precios desde BD, combos, notas, exclusiones curadas, extras de pizza, `localStorage` e idempotencia) → `/kitchen` (audio/Wake Lock, receta en drawer, Undo/Cancelar/Historial, filtros por estación) → `/board` (TV pública sin filtraciones).
- **Próximo bloque en el plan:** **Bloque 5 — Panel Operativo `/admin` ("86 / Agotado", Precios y KPIs)** — migración persistente a `schema v6` (`_schema_meta` para que `seed.sql` no pise cambios de `/admin`, `orders.served_at`), APIs `/api/admin/products`, `/api/admin/products/[id]` (`CATALOG_UPDATED`), `/api/admin/metrics` con zona horaria `America/Bogota`, y UI `/admin`.
