# Bloque 3 — Pantalla Pública de Turnos (`/board`)

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-03-board-turnos`
- **Commit de código incluido:** `0aa56d9` (subpunto único 3.1)
- **Verificación al cierre:** `npm test` (`52/52 pass, 0 fail`) y `npx tsc --noEmit` (`0` errores)

---

## 1. Visión global del bloque

El Bloque 3 cierra el ciclo completo de experiencia del comensal (`Kiosko /kiosk → Cocina /kitchen → Sala /board`) con una pantalla pública pensada para un televisor o monitor en el mostrador:

1. **Legibilidad real de TV (4–5 metros):** tipografía gigante `font-mono` para `#order_number` y nombre del cliente sobre fondo oscuro de altísimo contraste (`#070709`), sin controles administrativos ni distracciones.
2. **Privacidad por diseño:** una proyección pura (`toPublicBoardTicket`) filtra cada orden dejando únicamente `{ id, order_number, customer_name, status, created_at, updated_at }` — jamás expone precios, descuentos, ítems detallados, `idempotency_key` ni `rating_token` (clave para las encuestas del Bloque 7).
3. **Tiempo real resiliente y coherente con KDS:** reutiliza las piezas base de los Bloques 1 y 2 (`createRealtimeSubscription`, `applyOrderCreatedEvent`, `applyOrderStatusChangedEvent`, `wakeLockManager` y `audio.ts`), destacando durante **8 segundos** (`READY_HIGHLIGHT_MS = 8000`) con pulso esmeralda y timbre opcional cada turno que entra por primera vez a `¡Listo para recoger!`.
4. **Navegación integrada:** añade la 4ª tarjeta en la portada (`/`) y un botón discreto `📺 Turnos` en el encabezado de `/kitchen`.

---

## 2. Cómo se conecta con el resto del sistema

```mermaid
flowchart LR
    K["/kiosk\n(POST /api/orders)"] -->|"ORDER_CREATED"| SSE["/api/realtime\n(EventHub SSE)"]
    KDS["/kitchen\n(Avanzar / Undo / Reabrir / Cancelar)"] -->|"ORDER_STATUS_CHANGED\n(con order completo)"| SSE
    SSE -->|"realtimeClient.ts\n(backoff 3s + resync)"| B["/board\n(boardState.ts + orderLifecycle.ts)"]
    B -->|"toPublicBoardTicket()\n(cero precios/tokens)"| P["Columna Izquierda:\nPreparando (created_at ASC)"]
    B -->|"didTransitionToReady()\n(pulso 8s + chime opcional)"| R["Columna Derecha:\n¡Listo para recoger! (updated_at DESC)"]
```

- **Reutiliza Bloque 1 (`realtimeClient.ts`):** se reconecta automáticamente cada `3000 ms` ante cortes de Wi-Fi y resincroniza con `GET /api/orders` en `onOpen({ isReconnect: true })`, `focus` y `visibilitychange`.
- **Reutiliza Bloque 2 (`orderLifecycle.ts`, `audio.ts`, `wakeLock.ts`):** los mismos reducers SSE del KDS garantizan que un **Deshacer** (`READY → IN_PREP`) devuelva el turno a *Preparando*, un **Entregado**/`CANCELLED` lo retire al instante, y un **Reabrir** (`SERVED → READY`) lo reinserte en *¡Listo para recoger!* con su animación de 8 segundos.

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **3.1** | `0aa56d9` | `2026-12-27_13-56` | Crea [`lib/board/boardState.ts`](../../lib/board/boardState.ts), [`app/board/_components/BoardColumn.tsx`](../../app/board/_components/BoardColumn.tsx) y [`app/board/page.tsx`](../../app/board/page.tsx) (TV de turnos en vivo con sanitización pública, pulso 8 s, timbre opcional y Wake Lock) + enlaces desde `/` y `/kitchen`. | [2026-12-27_13-56_0aa56d9.md](../commits/2026-12-27_13-56_0aa56d9.md) |

---

## 4. Tests que cubren el bloque

Toda la suite unitaria corre 100% offline con:
```bash
npm test && npx tsc --noEmit
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/board-state.test.ts`](../../tests/board-state.test.ts) *(nuevo en 3.1)* | **5** | Sanitización estricta en `toPublicBoardTicket` (cero `total_amount`, `combo_discount`, `idempotency_key`, `items`, `rating_token`), partición y ordenamiento (`preparing` ASC vs `ready` DESC), detección de paso a `READY` (`didTransitionToReady`, `READY_HIGHLIGHT_MS = 8000`, cero chimes duplicados), ciclo de vida SSE completo con Undo (`READY → IN_PREP`) y Reabrir (`SERVED → READY`), y verificación de rutas/enlaces y privacidad estática en `app/board/**`. |
| Suites previas (`recipes`, `kiosk-cart`, `realtime-client`, `hygiene`, `kitchen-*`) | **47** | Sin regresiones (Bloques 1–2 + 68 recetas/30 bases intactos). |

**Total al cierre del Bloque 3:** `52/52` pruebas unitarias pasando (`0` fallos) y `npx tsc --noEmit` con `0` errores.

---

## 5. Estado general del proyecto al cierre

- **Rama `innovations`:** tres bloques completos, verificados y etiquetados (`bloque-01-precios-idempotencia`, `bloque-02-kds-pro`, `bloque-03-board-turnos`), con el flujo en vivo `Kiosko → Cocina → TV de Turnos` 100% funcional de punta a punta.
- **Próximo bloque en el plan:** **Bloque 4 — Personalización Real en `/kiosk`, Pizzas y Persistencia `localStorage`** (`bistro-kiosk-cart:v1`, campo `notes` por ítem en `CartItemCard` y `OrderConfirmedModal`, exclusiones curadas por plato en [`lib/kiosk/exclusions.ts`](../../lib/kiosk/exclusions.ts) con 0 cebolla/piña en pizzas, y extras propios de pizzas con validación por categoría en servidor).
