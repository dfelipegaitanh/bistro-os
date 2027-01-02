# Gotchas y Deuda Técnica Activa — Bistro OS

## Gate Anti-Monolito (`RATCHET_BASELINE`)
- Archivos heredados congelados en `scripts/check-modularity.mjs` — **no pueden crecer**:
  - `lib/db/queries.ts` (`1822`) — prohibido sumar queries aquí; crear `lib/db/<dominio>.ts`.
  - `app/kitchen/page.tsx` (`690`), `app/recipes/prep/page.tsx` (`565`), `app/kiosk/page.tsx` (`459`), `app/finance/page.tsx` (`353`), `app/board/page.tsx` (`302`).
  - `lib/kiosk/cart.ts` (`610`), `lib/finance/analytics.ts` (`549`), `lib/recipes/prepCalculator.ts` (`486`).
  - `app/kiosk/_hooks/useKioskCart.ts` (`479`), `app/admin/_components/AdminCatalogPanel.tsx` (`437`), `app/kitchen/_components/RecipeQuickDrawer.tsx` (`427`).
- Componentes en alerta amarilla cerca del bloqueo (`350`):
  - `app/kiosk/_components/CartItemCard.tsx` (`336` — solo 14 líneas de margen).
  - `app/kiosk/_components/ComboBundleSection.tsx` (`327`), `CartDrawer.tsx` (`317`).
- `lib/ratings/ratings.ts` (`368`, alerta `> 250`, tope `400`).

## Trampas de Dominio y Código
- **Modificadores NO son tablas relacionales:** viven en `order_items.modifiers JSONB` (`{ without, extras }`), junto con `notes TEXT` y `combo_parent_id`.
- **Umbrales de `<TicketTimer />`:** `< 5m` verde, `5–10m` ámbar, `>= 10m` rojo pulsante (no `<10/10-20/>20`).
- **Precios y combos:** el servidor recalcula precios, extras y `COMBO_DISCOUNT_CAD = 1.5`; nunca confiar en precios enviados por el cliente.
- **Reproducción idempotente:** si `idempotency_key` ya existe, `POST /api/orders` devuelve HTTP `200` con `X-Idempotent-Replay: true` y **no** emite evento SSE.

## Flujo Git y Herramientas
- **Ramas:** `dev` es la rama de integración (`dev` → PR → `main`); `.githooks/` bloquea commit/push directo a `main`.
- **GitHub MCP:** el servidor MCP `github` ha fallado por credenciales inválidas (`Bad credentials`); usar `gh` CLI (`gh pr create`) cuando falle.
- **`.agents/teamwork/`:** contiene 95 archivos históricos trackeados del `/teamwork` inicial (no es configuración activa).
- **`docs/bloques/` y `docs/commits/`:** prohibido Mermaid, ASCII, `file://` y `#L...`; usar `bloque-guide`.
