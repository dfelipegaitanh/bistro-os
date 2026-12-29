# Bloque 2 — KDS Pro (`/kitchen`) + Puente Directo a `/recipes`

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-02-kds-pro`
- **Rango de commits de código:** `71d01d4` → `405b10a` (4 subpuntos atómicos)
- **Verificación al cierre:** `npm test` (`47/47 pass, 0 fail`) y `npx tsc --noEmit` (`0` errores)

---

## 1. Visión global del bloque

El Bloque 2 transforma `/kitchen` de un tablero Kanban básico a una **estación de cocina (KDS) real para operación continua**, resolviendo cuatro dolores concretos de turno:

1. **Audio confiable, pantalla siempre despierta y SSE resiliente (2.1):** se eliminó `playKitchenChime()` local (que creaba un `new AudioContext()` en cada pedido), conectando `/kitchen` a [`lib/utils/audio.ts`](../../lib/utils/audio.ts), [`lib/utils/wakeLock.ts`](../../lib/utils/wakeLock.ts) (`Pantalla fija: ON/OFF/N/D`) y [`lib/utils/realtimeClient.ts`](../../lib/utils/realtimeClient.ts) (reconexión automática + resync tras cortes de Wi-Fi).
2. **Consulta de recetas en 1 toque sin salir de cocina (2.2):** se extrajo `OrderTicketCard.tsx` y se creó `RecipeQuickDrawer.tsx`, permitiendo tocar cualquier plato o hijo de combo (`📖`) para abrir su guía de cocción/emplatado en un drawer lateral **sin desconectar SSE**, resaltando arriba en rojo/ámbar las exclusiones (`without`) y notas (`notes`) del ticket y tachando los ingredientes a omitir.
3. **Recuperación ante errores de dedo y auditoría de turno (2.3):** se amplió la máquina de estados en [`lib/kitchen/orderLifecycle.ts`](../../lib/kitchen/orderLifecycle.ts) y [`lib/db/queries.ts`](../../lib/db/queries.ts) para permitir rollback (`IN_PREP → PENDING`, `READY → IN_PREP`, `SERVED → READY`) dejando `CANCELLED` terminal; se añadió cancelación inline en 2 taps (cero `window.confirm`), toast flotante `[Deshacer]` de 6 segundos, drawer de **Historial** (`GET /api/orders?scope=history&limit=30`) y `order?: OrderSummary` en el evento SSE `ORDER_STATUS_CHANGED` para reinsertar tickets reabiertos en vivo.
4. **Coordinación por estación de cocina (2.4):** se propagó `category_id` en `OrderItemDetail` (BD y SSE) y se creó [`lib/kitchen/stations.ts`](../../lib/kitchen/stations.ts) (`Todas | Plancha | Freidora | Horno Pizza | Barra`) con contadores vivos y énfasis visual por ítem dentro de cada ticket, manteniendo atenuados los ítems de otras áreas para coordinar combos sin perder contexto.

---

## 2. Cómo se conectan los 4 subpuntos entre sí

Los 4 subpuntos construyen de forma progresiva una arquitectura modular en `lib/kitchen/*` (lógica 100% pura testeable en Node) y `app/kitchen/_components/*` (UI desacoplada):

```mermaid
flowchart LR
    S21["2.1 Audio + Wake Lock + SSE\n(kdsControls.ts + realtimeClient.ts)"] -->|"ORDER_CREATED /\nORDER_STATUS_CHANGED (order?)"| S23["2.3 Ciclo de Vida + Historial\n(orderLifecycle.ts + OrderHistoryDrawer)"]
    S23 -->|"Lista activa sincronizada\ny reabrible en vivo"| S24["2.4 Filtro por Estación\n(stations.ts + category_id)"]
    S24 -->|"Tickets filtrados con\nénfasis por estación"| S22["2.2 OrderTicketCard +\nRecipeQuickDrawer\n(recipeDrawer.ts)"]
    S22 -->|"GET /api/recipes/[id]\n(sin cortar SSE)"| REC["Manual de Recetas\n(/recipes/[id] y /recipes/bases)"]
```

- **2.1 sostiene la sesión del turno:** mantiene vivo el flujo de `/api/realtime` con resincronización tras caídas, desbloquea el audio en el primer gesto y evita que la pantalla se apague.
- **2.3 gobierna el estado de cada ticket sobre ese canal SSE:** `applyOrderCreatedEvent` y `applyOrderStatusChangedEvent` procesan avances, cancelaciones, deshacer y reaperturas (`SERVED → READY`) en tiempo real gracias a `payload.order`, y alimentan el drawer de Historial.
- **2.4 clasifica esos tickets vivos por área de cocina:** usando `category_id` (y fallback a `getRecipeByProductId`), calcula los contadores de `Plancha`, `Freidora`, `Horno Pizza` y `Barra` y filtra el tablero.
- **2.2 renderiza cada tarjeta y conecta con las 68 recetas:** `OrderTicketCard` reúne el resaltado por estación (2.4), la cancelación en 2 taps (2.3) y el botón `📖` en cada plato/hijo de combo para abrir `RecipeQuickDrawer` sin interrumpir el SSE (2.1).

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **2.1** | `71d01d4` | `2026-12-27_10-16` | Elimina `playKitchenChime()` local; conecta `audio.ts`, `wakeLockManager` (toggle `Pantalla fija`) y `createRealtimeSubscription` con resync en reconexión ([`lib/kitchen/kdsControls.ts`](../../lib/kitchen/kdsControls.ts)). | [2026-12-27_10-16_71d01d4.md](../commits/2026-12-27_10-16_71d01d4.md) |
| **2.2** | `8c5a6e6` | `2026-12-27_13-46` | Extrae `OrderTicketCard.tsx`, crea `RecipeQuickDrawer.tsx` y [`lib/kitchen/recipeDrawer.ts`](../../lib/kitchen/recipeDrawer.ts) para consultar `GET /api/recipes/[id]` sin cortar SSE, resaltando exclusiones/notas arriba. | [2026-12-27_13-46_8c5a6e6.md](../commits/2026-12-27_13-46_8c5a6e6.md) |
| **2.3** | `4443daa` | `2026-12-27_13-49` | Matriz compartida `VALID_ORDER_TRANSITIONS` (`SERVED → READY`, `CANCELLED` terminal), `?scope=history`, `order?` en `ORDER_STATUS_CHANGED`, cancelar en 2 taps, toast `[Deshacer]` 6 s y `OrderHistoryDrawer.tsx`. | [2026-12-27_13-49_4443daa.md](../commits/2026-12-27_13-49_4443daa.md) |
| **2.4** | `405b10a` | `2026-12-27_13-52` | Propaga `category_id` en `OrderItemDetail` (BD + SSE), crea [`lib/kitchen/stations.ts`](../../lib/kitchen/stations.ts) (`Todas | Plancha | Freidora | Horno Pizza | Barra`), contadores en vivo y resaltado/atenuado ítem por ítem. | [2026-12-27_13-52_405b10a.md](../commits/2026-12-27_13-52_405b10a.md) |

---

## 4. Tests que cubren el bloque

Toda la suite unitaria corre 100% offline con:
```bash
npm test && npx tsc --noEmit
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/kitchen-controls.test.ts`](../../tests/kitchen-controls.test.ts) *(nuevo en 2.1)* | **5** | Estados/etiquetas de audio y Wake Lock, `activateKdsMedia` (éxito, opt-out, rechazos), `toggleWakeLockState` (`ON↔OFF`, no soportado, denegado), degradación de `audio.ts`/`wakeLock.ts` sin DOM y regresión estática prohibiendo `new AudioContext(` / `playKitchenChime` en `app/kitchen/**`. |
| [`tests/kitchen-recipe-drawer.test.ts`](../../tests/kitchen-recipe-drawer.test.ts) *(nuevo en 2.2)* | **5** | `createRecipeDrawerTarget`, matching acento-insensible de exclusiones (`Sin Salsas` sin falsos positivos), `buildRecipeDrawerViewModel` (exclusiones + masas/adobos/aderezos deduplicados), cobertura del 100% de las **68 recetas** de `ALL_RECIPES` y agrupación padre-hijo de combos (`groupOrderItemsForTicket`). |
| [`tests/kitchen-order-lifecycle.test.ts`](../../tests/kitchen-order-lifecycle.test.ts) *(nuevo en 2.3)* | **6** | Matriz completa 5×5 de `VALID_ORDER_TRANSITIONS`, `canReopenOrder` / `canUndoTransition`, `parseHistoryLimit`, `applyOrderCreatedEvent`, `applyOrderStatusChangedEvent` (actualización, remoción, reinserción con `order`, fallback `needsRefetch`) y regresión estática prohibiendo `window.confirm(` en `app/kitchen/**`. |
| [`tests/kitchen-stations.test.ts`](../../tests/kitchen-stations.test.ts) *(nuevo en 2.4)* | **3** | Mapeo de las 7 categorías a las 4 estaciones, resolución de los **68 platos** (con `category_id` y vía fallback `product_id`), combos multi-estación, énfasis por ítem, filtrado y contadores. |
| Suites previas (`recipes`, `kiosk-cart`, `realtime-client`, `hygiene`) | **28** | Sin regresiones (Bloque 1 + 68 recetas/30 bases intactos). |

**Total al cierre del Bloque 2:** `47/47` pruebas unitarias pasando (`0` fallos) y `npx tsc --noEmit` con `0` errores.

---

## 5. Estado general del proyecto al cierre

- **Rama `innovations`:** dos bloques completos y etiquetados (`bloque-01-precios-idempotencia` y `bloque-02-kds-pro`), `working tree` limpio.
- **Contratos reutilizables listos para el Bloque 3 (`/board`):**
  - [`lib/kitchen/orderLifecycle.ts`](../../lib/kitchen/orderLifecycle.ts) ya expone `applyOrderCreatedEvent` y `applyOrderStatusChangedEvent` listos para que `/board` sincronice turnos y reinserte tickets reabiertos (`SERVED → READY`) al instante sin duplicar lógica.
  - [`app/api/orders/[id]/status/route.ts`](../../app/api/orders/[id]/status/route.ts) ya emite `order` completo en `ORDER_STATUS_CHANGED`.
  - [`lib/utils/realtimeClient.ts`](../../lib/utils/realtimeClient.ts), [`lib/utils/wakeLock.ts`](../../lib/utils/wakeLock.ts) y [`lib/utils/audio.ts`](../../lib/utils/audio.ts) están probados y listos para ser consumidos directo por `/board`.
- **Próximo bloque en el plan:** **Bloque 3 — Pantalla Pública de Turnos (`/board`)** ([`app/board/page.tsx`](../../app/board/page.tsx), [`app/board/_components/BoardColumn.tsx`](../../app/board/_components/BoardColumn.tsx), alto contraste legible a 4–5 m, columnas `Preparando` y `¡Listo para recoger!`, pulso de 8 s + chime opcional al pasar a `READY`, reconexión SSE con resync, `wakeLockManager` y accesos desde `/` y `/kitchen`).
