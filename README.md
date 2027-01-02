# Bistro OS — Self-Ordering Kiosk, Real-Time KDS & Recipe Manual

![Bistro OS — Self-Ordering Kiosk, Real-Time KDS & Recipe Manual](docs/assets/bistro-os-banner.svg)

A full-stack fast-casual Colombian street-food platform built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, and **PostgreSQL** (embedded WASM via `@electric-sql/pglite` locally, or standard `pg` pool via `DATABASE_URL`). All prices are in **CAD**.

## Core Modules

- **Home Hub (`/`)**: Navigation hub with live SSE connection status across all stations, including direct access to `/finance`.
- **Self-Ordering Kiosk (`/kiosk`)**: Touch-first menu catalog (`68` dishes), per-unit combo bundling (`Combo Criollo` with side/drink swaps and replication), ingredient exclusions & paid extras, mandatory customer name, star rating badges (`>= 3` votes), `"⭐ Mejor calificados"` filter, post-checkout `/rate/[token]` survey link, and idempotent order submission (`UUID v4` `idempotency_key`).
- **Kitchen Display System (`/kitchen`)**: Real-time Kanban board (`PENDING` → `IN_PREP` → `READY` → `SERVED`) fed by Server-Sent Events (`/api/realtime`), synthesized Web Audio API chimes, explicit combo parent-child grouping, modifier/notes badges (`✕` exclusions, `+` extras), order history drawer with survey links / rated badges, and an isolated memoized `<TicketTimer />` (`<5m` green, `5–10m` amber, `>=10m` red).
- **Order Status Board (`/board`)**: Public real-time turn display showing preparing and ready order numbers over SSE without exposing private rating tokens.
- **Operations Admin (`/admin`)**: Daily operational KPIs (`America/Bogota`), ratings summary panel (`AdminRatingsPanel`), inline price editing, and `86`/availability toggles broadcast live via `CATALOG_UPDATED`, with direct link to `/finance`.
- **Post-Delivery Survey (`/rate/[token]`)**: Mobile-first 1–5★ order and per-item rating flow with quick tags, 240-char comments, UUID validation, and atomic locks covering `NOT_FOUND`, `NOT_DELIVERED`, `CANCELLED`, and `ALREADY_RATED` states.
- **Finance & Profitability Dashboard (`/finance`)**: Revenue, prorated combo discounts, immutable historical COGS snapshots (`unit_cost_snapshot`), gross/net profit, operating expenses CRUD, 2×2 BCG Menu Engineering matrix (`star` / `workhorse` / `puzzle` / `dog` / `pending_cost`) crossed with `★` ratings, `00..23` hourly sales curve (`America/Bogota`), in-memory What-If simulator, and UTF-8 BOM CSV export (formula-injection safe).
- **Visual Recipe Manual (`/recipes` & `/recipes/[id]`)**: Step-by-step beginner-friendly prep guides for all **68 dishes** with dynamic category counts tied to active search/difficulty filters, URL-persisted filter state across navigation (`?category=&difficulty=&q=`), scalable ingredient checklists (`1x` / `2x` / `4x`), phase-grouped cooking timelines with built-in Web Audio timers, visual doneness cues, and layer-by-layer plating blueprints.
- **Batch Prep Calculator (`/recipes/prep`)**: Production prep-list calculator with presets, normalized unit consolidation, unquantified ingredient isolation (no `NaN`), reusable base discovery, clipboard export, and print-friendly layout (`print:`).
- **House Bases Library (`/recipes/bases`)**: Dedicated searchable section for the **30 reusable bases** (`24` sauces/dressings, `4` marinades/adobos, `2` artisan pizza doughs), featuring support photography, links to every dish using each base, and interactive hover/focus/tap quick-recipe popovers (`interestfor` + `popover="hint"` + progressive CSS Anchor Positioning with conditional polyfills).

## Catalog & Visual Assets

| Category (`id`) | Dishes | Notes |
| --- | :---: | --- |
| `burgers` — Hamburguesas Criollas | 16 | Combo-eligible |
| `dogs` — Perros Calientes Salvajes | 15 | Combo-eligible |
| `salchipapas` — Salchipapas Monumentales | 16 | Combo-eligible; thin-cut meat/chicken strips incl. *Bogotana Especial* |
| `pizzas` — Pizzas Carnívoras | 10 | Strictly carnivore (0 onion, 0 pineapple, 0 veggie toppings) with artisan doughs & *Salsa Rosada* |
| `sides` — Acompañamientos & Entradas | 4 | Combo sides |
| `drinks` — Bebidas Artesanales | 5 | Combo drinks |
| `desserts` — Postres Rápidos | 2 | Fast desserts |
| **Total** | **68** | **68 photos** in `public/images/products/` + **30 base photos** in `public/images/bases/` |

## API Endpoints

- `GET /api/menu` — Active categories and available products from PostgreSQL/PGlite, including aggregated `avg_rating` and `rating_count` via `LEFT JOIN`.
- `GET /api/orders` & `POST /api/orders` — Active KDS tickets (never exposing `rating_token`) and atomic idempotent order creation (server-authoritative pricing for extras, `combo_discount`, `modifiers JSONB`, `notes TEXT`, `combo_parent_id`, and `unit_cost_snapshot`).
- `PATCH /api/orders/[id]/status` — Validated order status transitions (setting `served_at`) with SSE broadcast.
- `GET /api/admin/metrics` — Daily operational KPIs (`America/Bogota`) and post-delivery `ratings` summary.
- `GET /api/admin/products` & `PATCH /api/admin/products/[id]` — Catalog listing and price/`86` availability updates (`CATALOG_UPDATED` broadcast).
- `GET /api/rate/[token]` & `POST /api/rate/[token]` — Post-delivery rating eligibility check and atomic 1–5★ submission (`RATING_SUBMITTED` broadcast).
- `GET /api/finance/report` — Aggregated profitability report (with prorated `combo_discount`, period-over-period delta, BCG matrix data, hourly curve, and cost coverage).
- `PATCH /api/finance/costs/[id]` — Updates `products.unit_cost` without mutating historical `order_items.unit_cost_snapshot`.
- `GET /api/finance/expenses`, `POST /api/finance/expenses` & `DELETE /api/finance/expenses/[id]` — Operating expenses CRUD.
- `GET /api/realtime` — Server-Sent Events stream (`ORDER_CREATED`, `ORDER_STATUS_CHANGED`, `CATALOG_UPDATED`, `RATING_SUBMITTED`).
- `GET /api/recipes` & `GET /api/recipes/[id]` — Filtered recipe catalog and individual dish guides.
- `POST /api/db/query` — Local database inspector query endpoint used by `/db`.

## Quick Start

```bash
npm install
npm run dev
```

> **PGlite auto-sync & schema v8:** On first boot (and whenever `CURRENT_SCHEMA_VERSION` advances in `lib/db/index.ts`, currently `8`), the server initializes `lib/db/schema.sql` and applies idempotent DDL migrations (`_schema_meta`, `served_at`, `rating_token`, `order_ratings`, `item_ratings`, `unit_cost`, `unit_cost_snapshot`, `expenses`). `seed.sql` runs automatically **only when `products` is empty**, so upgrades preserve `/admin` edits. `npm run db:seed` is a **manual full reset**—run it only while `npm run dev` is stopped so processes do not contend for the lock under `data/pglite_db/`.

### Useful Scripts

```bash
npm run dev               # Start Next.js dev server on http://localhost:3000
npm run dev:sandbox       # Isolated sandbox dev server on :3001 (data/pglite_sandbox/)
npm run build             # Production build
npm test                  # Run Node unit test suite (tests/**/*.test.ts)
npm run test:integration  # Run isolated memory:// HTTP integration suite (.next-integration)
npm run db:seed           # Manual full DB reset & seed (run only while dev server is stopped)
```

### Block & Commit Documentation

Detailed junior-friendly logs for each commit and block summary live in [`docs/commits/`](docs/commits/) and [`docs/bloques/`](docs/bloques/) (covering tags `bloque-01-precios-idempotencia` through `bloque-08-finanzas-rentabilidad`).

---

## Agent Architecture (`AGENTS.md`, `.agents/skills/` & `.agents/brain/`)

This workspace follows the Antigravity customization layout: always-on project invariants live in [`AGENTS.md`](AGENTS.md) at the repository root, on-demand domain procedures live as standardized skills under `.agents/skills/*/SKILL.md` (progressive disclosure), and curated operational memory (domain invariants, contracts, ADRs, gotchas, and active focus) lives under [`.agents/brain/`](.agents/brain/INDEX.md).

### How the Skills Work Together

```mermaid
flowchart LR
    U["User Request"] --> A0["AGENTS.md (always-on invariants)"]
    A0 --> D["db-architect"]
    D -- "PostgreSQL / PGlite DDL + types/domain.ts" --> T["tablet-ui"]
    T -- "/kiosk UI + UUID idempotency_key + POST /api/orders" --> K["kds-engineer"]
    K -- "/kitchen SSE Kanban + TicketTimer + Web Audio" --> R["reliability-tester"]
    R -- "Double-submit & Wi-Fi Drop Verification" --> A["architecture-audit"]
    A -- "Modularity Gate & Kiosk -> DB -> Kitchen Audit" --> U
```

### 1. Always-On Rules ([`AGENTS.md`](AGENTS.md))

- **Anti-Monolith Modularity Gate (`npm run check:modularity`):** Layer line caps for `app/api/**/route.ts`, `app/**/page.tsx`, `_components/`/`_hooks/`, and `lib/` with a frozen `RATCHET_BASELINE` in `scripts/check-modularity.mjs` (excluding `lib/recipes/data/**`, `scripts/seed.ts`, `types/**`, `tests/**`, and `*.d.ts`).
- **Branch Protection:** Work on `dev` or feature branches (no direct commits/pushes to `main`; enforced locally via `.githooks`).
- **README Sync & `docs/` Flow Diagram Rules:** Automatically sync affected `README.md` sections when routes, APIs, schema, business rules, scripts, or agent architecture change; enforce dark-mode SVGs in `docs/bloques/` via `bloque-guide`.

### 2. On-Demand Skills (`.agents/skills/`)

- **`db-architect`** ([`SKILL.md`](.agents/skills/db-architect/SKILL.md))  
  **Scope:** Data layer (`lib/db/`), SQL schemas (`lib/db/schema.sql`), and TypeScript contracts (`types/`).  
  **Technical Responsibilities:** Enforces `idempotency_key` (`UUID UNIQUE`), `order_items` (`modifiers JSONB`, `notes TEXT`, `combo_parent_id`, `unit_price`, `unit_cost_snapshot`), order lifecycle states (`PENDING`, `IN_PREP`, `READY`, `SERVED`, `CANCELLED`), and keeps `lib/db/queries.ts` frozen by placing new queries in domain modules.

- **`tablet-ui`** ([`SKILL.md`](.agents/skills/tablet-ui/SKILL.md))  
  **Scope:** Customer-facing ordering interfaces (`app/kiosk/`) and pure cart domain logic (`lib/kiosk/`).  
  **Technical Responsibilities:** Enforces touch-ergonomic UIs (minimum `48px x 48px` targets), native HTML5 `<dialog>` / Popover API overlays, `localStorage` cart persistence (`lib/kiosk/cartStorage.ts`), client-generated UUID v4 idempotency tokens, and `app/kiosk/` modularity boundaries.

- **`kds-engineer`** ([`SKILL.md`](.agents/skills/kds-engineer/SKILL.md))  
  **Scope:** Real-time Kitchen Display System (`app/kitchen/`) and SSE updates (`/api/realtime`).  
  **Technical Responsibilities:** Uses memoized `<TicketTimer />` badges (`<5m` green, `5–10m` amber, `>=10m` red), **Web Audio API** notification chimes (zero external MP3s), Wake Lock / View Transitions APIs, and `app/kitchen/` modularity boundaries.

- **`reliability-tester`** ([`SKILL.md`](.agents/skills/reliability-tester/SKILL.md))  
  **Scope:** Concurrency, data integrity, and network resilience (`npm test`, `npm run test:integration`, `npm run check:modularity`).  
  **Technical Responsibilities:** Validates burst double-submit protection (5 rapid clicks confirming only 1 order is persisted), modifier/combo/pricing consistency, and offline/Wi-Fi recovery.

- **`architecture-audit`** ([`SKILL.md`](.agents/skills/architecture-audit/SKILL.md))  
  **Scope:** Structural code reviews and architectural coherence (replaces the legacy `auditor_arquitectura` rule).  
  **Technical Responsibilities:** Runs `npm run check:modularity`, reviews Next.js App Router boundaries and end-to-end state coherence (`kiosk -> DB -> KDS`), and enforces direct critiques with actionable refactors. Explicitly excludes security/auth and test-suite audits unless requested.

- **`bloque-guide`** ([`SKILL.md`](.agents/skills/bloque-guide/SKILL.md))  
  **Scope:** Dark-mode SVG flow diagrams for `docs/bloques/*.md` and strict relative-link validation (`verify-bloque-guides.mjs`).

- **`trello-board`** ([`SKILL.md`](.agents/skills/trello-board/SKILL.md))  
  **Scope:** Board, list, and label ARIs for the project's **Bristo OS** Trello board (loaded only when working with Trello).

- **`brain-learning-loop`** ([`SKILL.md`](.agents/skills/brain-learning-loop/SKILL.md))  
  **Scope:** Post-change sync procedure keeping `.agents/brain/` (`domain-truth.md`, `contracts/`, `decisions/`, `lessons/gotchas.md`, `specs/active.md`) aligned with the real codebase under strict line-count diets.

### 3. Operational Brain (`.agents/brain/`)

Curated reference memory loaded selectively via [`INDEX.md`](.agents/brain/INDEX.md) and governed by [`PROTOCOL.md`](.agents/brain/PROTOCOL.md) (separate from `README.md`): full schema and route inventory for all modules (`domain-truth.md`), cross-module contracts (`contracts/` — starting with `orders-kiosk-kds.md` and expanding per domain on demand), ADRs (`decisions/`), frozen ratchet debt and gotchas (`lessons/gotchas.md`), and current branch focus (`specs/active.md`).

### 4. Multi-Agent Teamwork Workspace (`.agents/teamwork/`)

Historical execution workspace from the initial `/teamwork` multi-agent build, containing scoped briefings, dispatches, and handoffs for:
- **Control & Monitoring:** `orchestrator` (milestone gating), `sentinel` (stall/health monitoring), `interviewer` (requirements capture).
- **Discovery & Research:** `survey_explorer_infra`, `survey_miner_db`, `survey_miner_ui`, `m1_explorer_1..3`, `audit_remediation_explorer`.
- **Implementation & Verification:** `m1_worker_1`, `frontend_ui_worker`, `e2e_test_writer`, `m1_reviewer_1..2`, `m1_challenger_1..2`, `m1_auditor_1`, and `victory_auditor` (independent end-to-end verification against the live Next.js server).
