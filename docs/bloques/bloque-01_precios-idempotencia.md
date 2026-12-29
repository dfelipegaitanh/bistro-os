# Bloque 1 — Fuente Única de Precios, Idempotencia Real e Higiene Base

- **Rama:** `innovations`
- **Etiqueta (tag):** `bloque-01-precios-idempotencia`
- **Rango de commits de código:** `2df8772` → `a941389` (4 subpuntos atómicos)
- **Estado:** Cerrado y verificado (`28/28` UTs pasando, `npx tsc --noEmit` con `0` errores)

---

## 1. Visión global del bloque

El objetivo del Bloque 1 fue blindar los cimientos del flujo de compra en `/kiosk` y limpiar deuda técnica rápida antes de construir módulos nuevos (`/kitchen` Pro, `/board`, `/admin`, `/rate`, `/finance`):

1. **Coherencia total de dinero:** lo que el comensal ve en `/kiosk` (platos sueltos, deltas de bebidas/acompañamientos, precio base del Combo Criollo y totales) ahora deriva **100% del catálogo de PostgreSQL/PGlite** servido por `GET /api/menu`, eliminando los precios viejos escritos a mano en [`lib/kiosk/cart.ts`](../../lib/kiosk/cart.ts) y los `+$7.50 CAD` hardcodeados en la UI.
2. **Validación estricta de combos:** tanto el cliente como el servidor (`createOrderAtomic` en [`lib/db/queries.ts`](../../lib/db/queries.ts)) comparten `validateComboChildren()`, exigiendo exactamente **1 acompañamiento disponible + 1 bebida disponible** por plato principal elegible (`quantity === 1`).
3. **Cero órdenes duplicadas:** el `idempotency_key` ahora vive en la sesión del carrito con una máquina de estados pura: sobrevive a doble click y a reintentos tras caídas de red o errores `5xx`/`408`/`429`, y rota automáticamente cuando el usuario corrige su carrito después de un `400` definitivo.
4. **Sincronización en vivo sin desperdiciar red:** se eliminó el polling ciego cada 3 segundos en `/kiosk` y se reemplazó por un cliente SSE reutilizable ([`lib/utils/realtimeClient.ts`](../../lib/utils/realtimeClient.ts)) con reconexión automática a `3000 ms` y resincronización tras reconexión, `focus` o `visibilitychange`.
5. **Higiene base:** se actualizaron el conteo dinámico de 7 categorías en la portada ([`app/page.tsx`](../../app/page.tsx)), el atajo SQL roto en `/db` (`table_id` → `customer_name`) y los enlaces verificados del header de `/kiosk`.

---

## 2. Cómo se conectan los 4 subpuntos entre sí

Los subpuntos forman una cadena directa donde cada pieza habilita a la siguiente (y prepara el terreno para el Bloque 5 `/admin`):

```mermaid
flowchart LR
    S13["1.3 SSE Auto-Reconnecting\n(realtimeClient.ts)"] -->|"CATALOG_UPDATED /\nreconnect / focus"| API["GET /api/menu"]
    API --> S11["1.1 Precios desde BD\n(buildProductsById +\nbuildComboOptions)"]
    S11 --> S12["1.2 Reconciliación + Idempotencia\n(reconcileCartWithCatalog +\nIdempotencySessionState)"]
    S12 -->|"POST /api/orders\n(mismo UUID en reintento)"| DB["lib/db/queries.ts\n(validateComboChildren)"]
    S14["1.4 Higiene Base\n(home, /db SQL, header /kiosk)"] -.->|"Contratos consistentes\ncon schema.sql y seed.sql"| DB
```

- **1.3 alimenta en vivo a 1.1:** cuando ocurre un cambio de catálogo (`CATALOG_UPDATED`) o vuelve la conexión Wi-Fi (`onOpen({ isReconnect: true })`), `/kiosk` vuelve a llamar `GET /api/menu` sin hacer polling cada 3 s.
- **1.1 alimenta a 1.2:** `buildProductsById()` y `buildComboOptions()` recalculan los precios vigentes, `baseComboPrice`, los deltas (`limonada-panela` y `soda-lulo` = `$5.50` / `+$2.00`) e `isComboAvailable`.
- **1.2 protege al carrito y al checkout:** `reconcileWithCatalog()` refresca el carrito con los datos nuevos de 1.1, alerta en banners inline si algún plato o componente de combo se agotó (86) y bloquea el checkout hasta que el usuario lo corrija. Si ocurre una falla de red al enviar, conserva el mismo `idempotency_key`; si el servidor devuelve `400` (por ejemplo, una carrera de último segundo contra 86), dispara `loadMenu(false)` y rota el UUID al editar el carrito.
- **1.4 cierra inconsistencias transversales:** alinea los textos de inicio con las 7 categorías reales, corrige el explorador `/db` para auditar órdenes con `customer_name` y `combo_discount`, y asegura que todos los enlaces del header de `/kiosk` apunten a rutas existentes.

---

## 3. Tabla de commits del bloque

| Hash | Fecha | Subpunto | Resumen | Documentación |
| :--- | :--- | :--- | :--- | :--- |
| `2df8772` | `2026-12-27_10-03` | **1.1** | Deriva opciones/deltas/precio base del Combo Criollo desde BD (`buildComboOptions`, `buildProductsById`), actualiza totales en vivo y valida estrictamente 1 `side` + 1 `drink` en `createOrderAtomic`. | [2026-12-27_10-03_2df8772.md](../commits/2026-12-27_10-03_2df8772.md) |
| `300e3b3` | `2026-12-27_10-07` | **1.2** | Persiste `idempotency_key` por sesión de carrito con reglas de rotación puras, agrega `reconcileCartWithCatalog` y reemplaza `alert()` por banners inline + bloqueo de checkout ante ítems agotados. | [2026-12-27_10-07_300e3b3.md](../commits/2026-12-27_10-07_300e3b3.md) |
| `f0d0aaa` | `2026-12-27_10-10` | **1.3** | Elimina el polling de 3 s en `/kiosk` y crea [`lib/utils/realtimeClient.ts`](../../lib/utils/realtimeClient.ts) con reconexión SSE automática (`3000 ms`), resync en reconexión/`focus`/`visibilitychange` y badge `"Reconectando..."`. | [2026-12-27_10-10_f0d0aaa.md](../commits/2026-12-27_10-10_f0d0aaa.md) |
| `a941389` | `2026-12-27_10-12` | **1.4** | Corrige conteo dinámico de 7 categorías (incl. `pizzas`) en [`app/page.tsx`](../../app/page.tsx), arregla atajo SQL de `/db` (`table_id` → `customer_name`) y añade enlace `📖 Recetas` en el header de `/kiosk`. | [2026-12-27_10-12_a941389.md](../commits/2026-12-27_10-12_a941389.md) |

---

## 4. Tests que cubren este bloque

Todos los módulos nuevos de lógica pura ([`lib/kiosk/cart.ts`](../../lib/kiosk/cart.ts), [`lib/utils/realtimeClient.ts`](../../lib/utils/realtimeClient.ts)) usan **imports relativos `.ts` + `import type`** para ejecutarse directamente con el test runner nativo de Node sin tocar base de datos ni levantar servidor:

```bash
npm test && npx tsc --noEmit
```

| Archivo de test | Cantidad | Qué cubre |
| :--- | :---: | :--- |
| [`tests/kiosk-cart.test.ts`](../../tests/kiosk-cart.test.ts) *(nuevo en 1.1, ampliado en 1.2)* | **11 UTs** | Precios/deltas reales contra [`lib/db/seed.sql`](../../lib/db/seed.sql) (`limonada-panela` y `soda-lulo` = `$5.50` / `+$2.00`), reajuste dinámico ante cambios de precio y agotamiento parcial/total (`isComboAvailable === false`), `computeCartTotals` con precios en vivo y casos borde, `validateComboChildren` (duplicados, incompletos, categorías ajenas, agotados, `qty !== 1`), `reconcileCartWithCatalog` sin bucles ni mutaciones innecesarias, recuperación tras restock y matriz completa de rotación/retención de `idempotency_key`. |
| [`tests/realtime-client.test.ts`](../../tests/realtime-client.test.ts) *(nuevo en 1.3)* | **5 UTs** | Conexión inicial (`isReconnect: false`), despacho de `CATALOG_UPDATED`, reconexión tras `onerror` con backoff exacto de `3000 ms` y deduplicación de timers, recuperación ante excepción en el constructor de `EventSource`, cancelación de timers/silencio post-`close()`, y regresión estática asegurando ausencia de `setInterval(...loadMenu)` en [`app/kiosk/page.tsx`](../../app/kiosk/page.tsx). |
| [`tests/hygiene.test.ts`](../../tests/hygiene.test.ts) *(nuevo en 1.4)* | **3 UTs** | Validación de columnas de todos los atajos SQL de [`app/db/page.tsx`](../../app/db/page.tsx) contra [`lib/db/schema.sql`](../../lib/db/schema.sql) (y ausencia de `table_id`), coherencia del conteo dinámico de 7 categorías en [`app/page.tsx`](../../app/page.tsx) contra [`lib/db/seed.sql`](../../lib/db/seed.sql), y existencia real en disco de las rutas enlazadas en el `<header>` de [`app/kiosk/page.tsx`](../../app/kiosk/page.tsx). |
| [`tests/recipes.test.ts`](../../tests/recipes.test.ts) *(preexistente)* | **9 UTs** | Integridad de las 68 recetas, 30 bases compartidas y reglas de negocio de pizzas (cero regresión). |
| **Total al cierre del Bloque 1** | **28 UTs** | **28 pass / 0 fail** + `npx tsc --noEmit` (**0 errores**). |

---

## 5. Estado general del proyecto al cierre

- **Qué queda sólido y listo para operar:**
  - `/kiosk` calcula precios, deltas y totales únicamente desde el catálogo real de BD, reconcilia cambios en vivo sin `alert()`, protege envíos contra duplicados con `idempotency_key` por sesión y se mantiene sincronizado vía SSE auto-reconectable sin polling cada 3 s.
  - [`lib/utils/realtimeClient.ts`](../../lib/utils/realtimeClient.ts) queda listo como pieza base para reutilizar en `/kitchen`, `/board` y `/admin`.
  - La portada `/`, `/db` y el encabezado de `/kiosk` están sincronizados con el esquema actual (`v5`) y las 7 categorías del menú.
- **Qué sigue en la hoja de ruta (`innovations`):**
  - **Bloque 2 (siguiente):** KDS Pro en `/kitchen` — unificar audio con [`lib/utils/audio.ts`](../../lib/utils/audio.ts), activar `wakeLockManager`, puente rápido a recetas (`RecipeQuickDrawer`), cancelar/deshacer/historial (`SERVED -> READY`, `CANCELLED` terminal) y filtros por estación de cocina ([`lib/kitchen/stations.ts`](../../lib/kitchen/stations.ts)).
  - **Bloques 3–8 pendientes:** Pantalla pública `/board`, personalización real + `localStorage` + extras de pizza en `/kiosk`, panel `/admin` (con migración `schema v6` y `_schema_meta`), calculadora `/recipes/prep` + tests de integración aislados en `memory://`, encuestas `1–5★` (`/rate/[token]`) y módulo financiero `/finance`.
