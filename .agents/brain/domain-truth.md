# Domain Truth — Bistro OS

> Fuente de verdad semántica verificada contra el código de `dev`. Si algo diverge, **el código gana** y este archivo se actualiza en el mismo cambio.

## 1. Stack y Persistencia
- **App:** Next.js App Router (`^15.0.3`), React `19`, TypeScript `5.6`, Tailwind CSS `3.4`.
- **DB:** PostgreSQL (`pg`) / PGlite embebido (`@electric-sql/pglite`, datos locales en `data/`).
- **Schema:** `lib/db/schema.sql` — versión persistente **`CURRENT_SCHEMA_VERSION = 8`** (`lib/db/index.ts`).
- **Seed:** `scripts/seed.ts` (`npm run db:seed`).

## 2. Tablas SQL Reales (`lib/db/schema.sql`)
- `_schema_meta` — control de versión y migraciones (`key`, `value`, `updated_at`).
- `categories` — categorías del menú (`id`, `name`, `display_order`, `is_active`).
- `products` — platos en CAD (`id`, `category_id`, `base_price`, `unit_cost`, `image_url`, `is_available`).
- `orders` — comandas (`id`, `order_number SERIAL`, `idempotency_key UUID UNIQUE`, `customer_name`, `status`, `combo_discount`, `total_amount`, `served_at`, `rating_token UUID`).
- `order_items` — líneas (`order_id`, `product_id`, `quantity`, `unit_price`, `unit_cost_snapshot`, `subtotal`, **`modifiers JSONB`**, **`notes TEXT`**, **`combo_parent_id`**, `status`).
- `order_ratings` — calificación general post-entrega `1–5★` (`order_id` PK).
- `item_ratings` — calificación por línea real (`order_item_id UNIQUE`, `product_id`, `stars`, `tags JSONB`, `comment`).
- `expenses` — gastos para `/finance` (`category` check enum, `amount`, `expense_date`).

## 3. Estados y Constantes Clave
- **`OrderStatus`:** `'PENDING' | 'IN_PREP' | 'READY' | 'SERVED' | 'CANCELLED'` (en `orders.status` y `order_items.status`).
- **Combos (`lib/kiosk/cart.ts`):** `COMBO_DISCOUNT_CAD = 1.5` (aplicado cuando el plato principal tiene `side` + `drink` disponibles).
- **Notas (`lib/kiosk/cart.ts`):** `MAX_ITEM_NOTE_LENGTH = 240`.
- **Modificadores:** JSONB `'{"without":[],"extras":[]}'` (snapshots de extras en respuesta `OrderItemDetail`: `{ id, name, price }`).
- **`<TicketTimer />` (`app/kitchen/_components/TicketTimer.tsx`):** `< 5 min` verde (`emerald`), `5–10 min` ámbar (`amber`), `>= 10 min` rojo pulsante (`red`).

## 4. Rutas y Endpoints Reales
- **Páginas (`app/**/page.tsx` — 12):** `/`, `/kiosk`, `/kitchen`, `/board`, `/admin`, `/finance`, `/db`, `/rate/[token]`, `/recipes`, `/recipes/[id]`, `/recipes/bases`, `/recipes/prep`.
- **API (`app/api/**/route.ts` — 15):**
  - Órdenes y RT: `/api/orders`, `/api/orders/[id]/status`, `/api/realtime`, `/api/menu`.
  - Admin/DB: `/api/admin/metrics`, `/api/admin/products`, `/api/admin/products/[id]`, `/api/db/query`.
  - Finanzas: `/api/finance/report`, `/api/finance/costs/[id]`, `/api/finance/expenses`, `/api/finance/expenses/[id]`.
  - Ratings/Recetas: `/api/rate/[token]`, `/api/recipes`, `/api/recipes/[id]`.

## 5. Tiempo Real (SSE)
- Hub singleton: `lib/events/eventHub.ts` (`globalThis.__restaurant_event_hub__`), ring buffer de `50` eventos para reconexión (`getEventsSince`), heartbeat `: ping` cada `15s`.

## 6. Comandos de Verificación
- `npm test` — unit tests (`node --experimental-strip-types --test tests/**/*.test.ts`).
- `npm run test:integration` — pruebas de integración (`scripts/run-integration-tests.mjs`).
- `npm run check:modularity` — gate anti-monolito (ratchet en `scripts/check-modularity.mjs`).
- `npx tsc --noEmit` — chequeo de tipos.
