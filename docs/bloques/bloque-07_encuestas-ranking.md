# Bloque 7 — Encuestas de Satisfacción y Ranking 1–5★ (`/rate/[token]`)

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-07-encuestas-ranking`
- **Rango de commits de código:** `f8a3343` → `1675f79` (3 subpuntos atómicos)
- **Verificación al cierre:** `npm test` (`96/96 pass, 0 fail`), `npx tsc --noEmit` (`0` errores) y `npm run test:integration` (`7/7 pass, 0 fail`)

---

## 1. Visión global del bloque

El Bloque 7 cierra el ciclo de retroalimentación post-entrega del restaurante permitiendo calificar cada pedido y sus platos reales desde un enlace privado (`/rate/[token]`), sin exponer tokens en pantallas activas y manteniendo los promedios sincronizados en tiempo real entre `/kiosk`, `/kitchen` y `/admin`:

1. **Esquema v7, lógica pura y `LEFT JOIN` en menú (7.1):** agrega `orders.rating_token`, las tablas `order_ratings` e `item_ratings` y `RATING_SUBMITTED`, protegiendo `seed.sql` para no sobrescribir cambios de `/admin` cuando ya existen productos. Aísla `rating_token` fuera de `getKitchenOrders()` y calcula `avg_rating`/`rating_count` en `getMenu()` en una sola consulta.
2. **API transaccional y formulario móvil `/rate/[token]` (7.2):** implementa `GET`/`POST /api/rate/[token]` con guarda UUID, bloqueo `FOR UPDATE`, validación autoritativa de pertenencia `order_item_id -> product_id`, candado anti-duplicado (`ON CONFLICT (order_id) DO NOTHING`) y una vista móvil que cubre `NOT_FOUND`, `NOT_DELIVERED`, `CANCELLED` y `ALREADY_RATED`.
3. **Integración UI y pruebas HTTP end-to-end (7.3):** conecta el enlace `/rate/[token]` en `OrderConfirmedModal` (`/kiosk`) y `OrderHistoryDrawer` (`/kitchen`), añade badges `★` (`>= 3` votos) y el filtro `"⭐ Mejor calificados"` en `/kiosk`, suma `AdminRatingsPanel` en `/admin` con suscripción SSE a `RATING_SUBMITTED` y extiende la suite `memory://` con el escenario #8.

---

## 2. Cómo se conectan los 3 subpuntos entre sí

```mermaid
flowchart LR
    S71["7.1 Schema v7 + ratings.ts\n(rating_token, order/item_ratings,\nRATING_SUBMITTED, menu LEFT JOIN)"] --> S72["7.2 /api/rate/[token] + UI\n(FOR UPDATE, 404/409/400,\nRatingForm móvil 4 estados)"]
    S72 --> S73["7.3 Integración total + tests\n(/kiosk badges/filtro, /kitchen link,\nAdminRatingsPanel, HTTP test #8)"]
```

- **7.1 → 7.2:** define el modelo relacional, el guard `MIN_RATING_VOTES = 3` y el aislamiento del token privado sobre los que se apoyan `getOrderForRating` y `submitOrderRating`.
- **7.2 → 7.3:** cada voto exitoso (`201`) dispara `RATING_SUBMITTED` vía `eventHub`, actualizando de inmediato los promedios del menú en `/kiosk` y las métricas de `AdminRatingsPanel` en `/admin`.

---

## 3. Tabla de commits del bloque

| Subpunto | Hash | Fecha | Resumen | Documentación detallada |
| :---: | :---: | :---: | :--- | :--- |
| **7.1** | `f8a3343` | `2026-12-27_19-35` | Schema v7 (`rating_token`, `order_ratings`, `item_ratings`) sin re-seedear catálogos existentes, [`lib/ratings/ratings.ts`](../../lib/ratings/ratings.ts), evento `RATING_SUBMITTED` y `LEFT JOIN` en `getMenu()`. | [2026-12-27_19-35_f8a3343.md](../commits/2026-12-27_19-35_f8a3343.md) |
| **7.2** | `0e3307d` | `2026-12-27_19-36` | Endpoints `GET`/`POST /api/rate/[token]` con transacción `FOR UPDATE`, candados `404`/`409`/`400`, emisión SSE `RATING_SUBMITTED` y pantalla móvil `/rate/[token]`. | [2026-12-27_19-36_0e3307d.md](../commits/2026-12-27_19-36_0e3307d.md) |
| **7.3** | `1675f79` | `2026-12-27_19-38` | Enlaces `/rate/[token]` en `/kiosk` y `/kitchen`, badge `★` (`>= 3` votos), filtro `"⭐ Mejor calificados"`, `AdminRatingsPanel` y test HTTP #8 en `memory://`. | [2026-12-27_19-38_1675f79.md](../commits/2026-12-27_19-38_1675f79.md) |

---

## 4. Tests que cubren el bloque

Toda la verificación se corre con:
```bash
npm test && npx tsc --noEmit && npm run test:integration
```

| Archivo de pruebas | Tests | Qué cubre |
| :--- | :---: | :--- |
| [`tests/ratings.test.ts`](../../tests/ratings.test.ts) *(nuevo en 7.1)* | **7** | `validateRatingPayload`, `RATING_TAGS`, límite de 240 chars, `shouldShowRatingBadge` (`>= 3`), elegibilidad y `buildRatingsSummary`. |
| [`tests/ratings-api.test.ts`](../../tests/ratings-api.test.ts) *(nuevo en 7.2)* | **3** | Guard UUID (`isValidRatingToken`), estados de elegibilidad y errores `404`/`409` en `checkRatingSubmissionEligibility`. |
| [`tests/ratings-ui.test.ts`](../../tests/ratings-ui.test.ts) *(nuevo en 7.3)* | **2** | Contratos UI de badges, filtro de mejor calificados y enlaces de encuesta. |
| Suites unitarias previas (Bloques 1–6) | **84** | Sin regresiones ([`tests/admin-migration-timerange.test.ts`](../../tests/admin-migration-timerange.test.ts) ajustado a `>= 6`). |
| [`tests/integration/orders.integration.mjs`](../../tests/integration/orders.integration.mjs) *(ampliado en 7.3)* | **7** *(+1 nuevo)* | Escenario #8: `rating_token` ausente en `GET /api/orders`, `409` antes de `SERVED`, `404` inválido, `400` item ajeno, `201` voto, `409` duplicado, `is_rated` en historial, `avg_rating` en `/api/menu` y resumen `ratings` en `/api/admin/metrics`. |

**Total al cierre del Bloque 7:** **`96/96` UTs pasando (`0` fallos)**, **`npx tsc --noEmit` con `0` errores** y **`7/7` tests de integración HTTP pasando (`0` fallos)** sobre BD efímera `memory://`.

---

## 5. Estado general del proyecto al cierre

- **Rama `innovations`:** siete bloques completos, verificados y etiquetados (`bloque-01-precios-idempotencia` → `bloque-07-encuestas-ranking`).
- **Observación menor no bloqueante (registrada por verificación):** en `getAdminDailyMetrics` ([`lib/db/queries.ts`](../../lib/db/queries.ts)), la consulta de `item_ratings` por producto no filtra `o.status = 'SERVED'` (solo aplica si una orden calificada llegara a reabrirse) y `recentFeedback` lee únicamente `item_ratings` (no comentarios generales order-only de `order_ratings`).
- **Alcance pendiente:** Bloque 8 y actualización final de [`README.md`](../../README.md) quedan listos para ejecutarse cuando `@coordinator` lo indique.
