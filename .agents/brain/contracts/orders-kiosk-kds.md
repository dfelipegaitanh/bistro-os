# Contrato — `Kiosko → POST /api/orders → DB → SSE → KDS`

> Fuente de verdad literal: `types/domain.ts`, `types/events.ts`, `app/api/orders/route.ts` y `lib/db/schema.sql`.

## 1. Request `POST /api/orders` (`CreateOrderRequest`)
```ts
{
  idempotency_key: string; // UUID v1–v5 válido (cliente genera UUID v4)
  customer_name: string;   // Obligatorio tras .trim()
  items: OrderItemInput[]; // Mínimo 1 elemento
}
```
Cada `OrderItemInput`:
```ts
{
  product_id: string;
  quantity: number;                                 // > 0
  modifiers?: { without?: string[]; extras?: string[] };
  notes?: string;                                   // Cap: MAX_ITEM_NOTE_LENGTH (240)
  combo_children?: {
    product_id: string;
    modifiers?: { without?: string[]; extras?: string[] };
    notes?: string;
  }[];
}
```

## 2. Respuestas y Semántica Idempotente
- **`201 Created`** (orden nueva): `{ success: true, order: OrderSummary, replayed: false }` + broadcast SSE `ORDER_CREATED`.
- **`200 OK`** (replay de `idempotency_key`): `{ success: true, order: OrderSummary, replayed: true }` + header `X-Idempotent-Replay: true` + **sin** broadcast SSE.
- **`400 Bad Request`**: JSON malformado, UUID inválido, `items` vacío, `customer_name` vacío o error de validación en `createOrderAtomic`.

## 3. Persistencia (`orders` y `order_items`)
- `orders`: `idempotency_key UUID UNIQUE`, `combo_discount`, `total_amount` (recalculados en servidor), `status` (`OrderStatus`), `rating_token UUID`.
- `order_items`: cada ítem/combo hijo guarda `unit_price`, `unit_cost_snapshot`, `subtotal`, `modifiers JSONB`, `notes TEXT`, `combo_parent_id` (FK a `order_items.id`), `status`.

## 4. Respuesta `OrderSummary` / `OrderItemDetail`
- `OrderSummary`: `id`, `order_number`, `idempotency_key`, `customer_name?`, `status`, `combo_discount?`, `total_amount`, `items: OrderItemDetail[]`, `served_at?`, `rating_token?`, `is_rated?`, `created_at`, `updated_at`.
- `OrderItemDetail`: `id`, `product_id`, `product_name`, `category_id?`, `quantity`, `unit_price`, `unit_cost_snapshot?`, `subtotal`, `status?`, `modifiers?: { without: string[]; extras: { id, name, price }[] }`, `notes?`, `combo_parent_id?`.

## 5. Eventos SSE (`GET /api/realtime`, `types/events.ts`)
- `ORDER_CREATED`: `{ order: OrderSummary }`
- `ORDER_STATUS_CHANGED`: `{ order_id, order_number?, old_status, new_status, updated_at?, order? }`
- `CATALOG_UPDATED`: `{ timestamp, reason? }`
- `RATING_SUBMITTED`: `{ order_id, order_number?, stars, submitted_at }`
- Formato frame: `id: <ts_counter>\nevent: <type>\ndata: <json>\n\n` (heartbeat `: ping` cada 15s, buffer 50 eventos).

## 6. `GET /api/orders`
- Sin `scope`: `{ success: true, orders }` desde `getKitchenOrders()`.
- Con `?scope=history&limit=N`: historial desde `getOrderHistory(parseHistoryLimit(limit, 30))`.
