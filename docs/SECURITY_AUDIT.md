# Auditoría de Seguridad — Bistro OS

> **Fecha:** 2026-12-28  
> **Tablero Trello:** [Bristo OS](https://trello.com/b/8YI3jchX/bristo-os) → columna `Seguridad (Auditoría)`  
> **Estado:** Hallazgos documentados (sin remediación aplicada aún en código).

---

## Resumen

| # | Severidad | Hallazgo | Tarjeta Trello |
| - | --------- | -------- | -------------- |
| 1 | Crítico | Ejecución arbitraria de SQL y exposición total de BD en `/api/db/query` y `/db` | [sCuM5SGP](https://trello.com/c/sCuM5SGP) |
| 2 | Crítico | Ausencia total de autenticación y RBAC en `/admin`, `/finance` y `/kitchen` | [uAIPQubV](https://trello.com/c/uAIPQubV) |
| 3 | Alto | Fuga de `rating_token` privados vía SSE, historial público y replay de `idempotency_key` | [cfTLbILO](https://trello.com/c/cfTLbILO) |
| 4 | Alto | Exposición pública de costos confidenciales (`unit_cost` y `unit_cost_snapshot`) | [tWVjLE3u](https://trello.com/c/tWVjLE3u) |
| 5 | Alto | Riesgo de DoS por falta de límites en órdenes, SSE, rangos de fechas y rate limiting | [EDnQzjKL](https://trello.com/c/EDnQzjKL) |
| 6 | Medio | `.gitignore` sin exclusión de `.env*`, fuga de `err.message` y TLS en `pg.Pool` | [g8DUYlMf](https://trello.com/c/g8DUYlMf) |
| 7 | Medio | Ausencia de cabeceras HTTP de seguridad (CSP, anti-clickjacking, `Referrer-Policy`) y CSRF | [a6EGyI77](https://trello.com/c/a6EGyI77) |
| 8 | Medio | Vulnerabilidades en dependencias NPM (`postcss`, `postcss-selector-parser`) y rangos laxos | [vmFhyzjq](https://trello.com/c/vmFhyzjq) |

---

## Detalle de hallazgos

### 1. [CRÍTICO] Ejecución arbitraria de SQL en `/api/db/query` y `/db`
- **Archivos:** `app/api/db/query/route.ts`, `app/db/page.tsx`
- **Problema:** `POST /api/db/query` tiene un comentario `// Safety check: allow read/inspection queries primarily` pero ejecuta `db.query(sql)` sin ninguna validación, auth ni guard de entorno. Además, el regex `/INSERT|UPDATE|DELETE/i` dispara `CATALOG_UPDATED` por SSE en falsos positivos (y no cubre `TRUNCATE`/`ALTER`), y `GET` no cita `selectedTable` con comillas dobles.
- **Remediación:**
  - Bloquear la ruta fuera de desarrollo (`process.env.NODE_ENV === 'production'` → `404`) o exigir auth de admin + `ALLOW_DB_CONSOLE=true`.
  - Restringir `POST` a solo lectura (`SELECT`/`EXPLAIN`/`WITH` o transacción `READ ONLY`) salvo modo escritura explícito.
  - Citar `"${selectedTable}"` en `GET` y afinar la detección de mutaciones.

### 2. [CRÍTICO] Ausencia total de autenticación y RBAC en `/admin`, `/finance` y `/kitchen`
- **Archivos:** `app/api/admin/**`, `app/api/finance/**`, `app/api/orders/[id]/status/route.ts`, `lib/admin/metrics.ts`, `app/page.tsx`
- **Problema:** No existe `middleware.ts` ni verificación de sesión/PIN en los endpoints administrativos, financieros ni de cocina. `validateAdminProductPatch` permite `base_price: 0`.
- **Impacto:** Cualquier cliente en la red puede cambiar precios a `$0.00 CAD`, marcar toda la carta como agotada (`86`), leer o borrar gastos/costos y cancelar o cerrar órdenes ajenas.
- **Remediación:**
  - Implementar autenticación server-side con sesiones firmadas (`HttpOnly`, `Secure`, `SameSite=Strict`) y RBAC (`OWNER`/`ADMIN` para `/admin` y `/finance`; `KITCHEN`/`ADMIN` para `/kitchen` y cambio de estado de órdenes).
  - Proteger tanto los Route Handlers como las páginas con `middleware.ts`.
  - Exigir `base_price > 0` salvo promoción explícitamente autorizada.

### 3. [ALTO] Fuga de `rating_token` privados vía SSE, historial público y replay de `idempotency_key`
- **Archivos:** `app/api/orders/route.ts`, `lib/db/queries.ts`, `lib/events/eventHub.ts`
- **Problema:**
  1. `POST /api/orders` transmite `result.order` completo (incluyendo `rating_token`) por SSE `ORDER_CREATED`, y `eventHub` lo guarda en su ring buffer de 50 eventos (`Last-Event-ID`).
  2. `GET /api/orders?scope=history` devuelve hasta 100 órdenes con `rating_token` sin auth.
  3. `GET /api/orders` expone `idempotency_key` de órdenes activas; si alguien lo reenvía a `POST /api/orders` con cualquier payload dummy, no se valida el hash del body y devuelve `200` con el `rating_token` privado.
- **Remediación:**
  - Omitir `rating_token` e `idempotency_key` en `eventHub.broadcast` y en `GET /api/orders`.
  - Proteger `GET /api/orders?scope=history` con auth (`KITCHEN`/`ADMIN`).
  - Persistir un hash SHA-256 canónico de `{ customer_name, items }` junto al `idempotency_key` y responder `409`/`422` si no coincide.

### 4. [ALTO] Exposición pública de costos confidenciales (`unit_cost` y `unit_cost_snapshot`)
- **Archivos:** `lib/db/queries.ts` (`getMenu`, `ORDER_ITEMS_SELECT_SQL`, `mapOrderItemRow`), `app/api/menu/route.ts`, `app/api/orders/route.ts`
- **Problema:** `/api/menu` devuelve `unit_cost` públicamente a `/kiosk`, y `/api/orders` + SSE devuelven `unit_cost_snapshot` a `/board`, exponiendo el COGS y margen bruto real por plato.
- **Remediación:**
  - Separar DTOs públicos (`PublicProductDTO`, `PublicOrderSummaryDTO`) de DTOs internos/financieros.
  - Excluir `unit_cost` y `unit_cost_snapshot` de rutas públicas y eventos SSE.

### 5. [ALTO] Riesgo de DoS por falta de límites en órdenes, SSE, rangos de fechas y rate limiting
- **Archivos:** `app/api/orders/route.ts`, `lib/db/queries.ts`, `app/api/realtime/route.ts`, `lib/events/eventHub.ts`, `lib/utils/timeRange.ts`, `app/api/finance/**`
- **Problema:**
  - Sin tope en `item.quantity`, `items.length`, `modifiers.without.length` ni longitud previa de `customer_name`.
  - Sin rate limiting en `POST /api/orders` ni `POST /api/rate/[token]`.
  - `RestaurantEventHub` usa `setMaxListeners(0)` sin límite global ni por IP en `this.clients`.
  - `getPeriodUtcRange` permite rangos arbitrariamente largos y `listExpenses` no pagina.
- **Remediación:**
  - Aplicar cotas (`items.length <= 50`, `item.quantity <= 50`, `modifiers.without.length <= 20`, `customer_name.length <= 80`, `dayCount <= 366`, paginación en gastos).
  - Añadir rate limiting por IP / terminal en creación de pedidos y calificaciones.
  - Limitar conexiones SSE simultáneas por IP y total global.

### 6. [MEDIO] `.gitignore` sin exclusión de `.env*`, fuga de `err.message` y TLS en `pg.Pool`
- **Archivos:** `.gitignore`, `lib/db/index.ts`, `app/api/**/route.ts`
- **Problema:**
  - `.gitignore` no excluye `.env`, `.env.local` ni `.env.*` (riesgo directo al usar `DATABASE_URL` o secretos).
  - Varios endpoints devuelven `err?.message` crudo de Postgres/PGlite en respuestas `400`/`500`.
  - `pg.Pool` no configura `ssl` explícitamente para producción.
- **Remediación:**
  - Ignorar `.env*` (excepto `!.env.example`) en `.gitignore`.
  - Devolver mensajes genéricos en errores `500` y loguear el detalle solo en servidor.
  - Exigir `ssl: { rejectUnauthorized: true }` en `pg.Pool` cuando `NODE_ENV === 'production'`.

### 7. [MEDIO] Ausencia de cabeceras HTTP de seguridad y protección CSRF
- **Archivos:** `next.config.mjs`, endpoints `POST`/`PATCH`/`DELETE` en `app/api/**`, `app/rate/[token]/page.tsx`
- **Problema:** Faltan `Content-Security-Policy` (`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (clave para no filtrar tokens en `/rate/[token]`) y `Permissions-Policy`. Tampoco hay validación de cabecera `Origin` en mutaciones.
- **Remediación:**
  - Definir `async headers()` en `next.config.mjs` con las cabeceras anteriores.
  - Validar `Origin` contra el host permitido en todas las rutas mutadoras cuando se introduzcan sesiones por cookie.

### 8. [MEDIO] Vulnerabilidades en dependencias NPM y rangos laxos
- **Archivos:** `package.json`, `package-lock.json`
- **Problema:** `npm audit` reporta advisories en `postcss` (`GHSA-6g55-p6wh-862q`, `GHSA-r28c-9q8g-f849`, `GHSA-qx2v-qp2m-jg93`, `GHSA-fxqj-rqcc-2cmp`) y `postcss-selector-parser` (`GHSA-67xj-gfww-g738`). Además, `package.json` mantiene `"next": "^15.0.3"` (el lockfile actual resuelve `15.5.29`).
- **Remediación:**
  - Actualizar dependencias a versiones parcheadas (con `overrides` si aplica), subir el piso de `next` en `package.json` y agregar `npm audit --audit-level=high` al CI.
