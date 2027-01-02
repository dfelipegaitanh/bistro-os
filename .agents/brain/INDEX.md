# Brain Index — Bistro OS

> **Carga selectiva:** NO leas todo el Brain. Entra por tu tarea y abre solo los archivos indicados.

## Enrutamiento por tarea

| Si vas a... | Lee primero en el Brain | Complementa con |
| :--- | :--- | :--- |
| **Planificar o auditar arquitectura** | `domain-truth.md`, `specs/active.md`, `lessons/gotchas.md` | Skill `architecture-audit` |
| **Tocar esquema, queries o `types/domain.ts`** | `domain-truth.md`, `contracts/orders-kiosk-kds.md`, `lessons/gotchas.md` | Skill `db-architect`, `lib/db/schema.sql` |
| **Tocar `/kiosk` o `lib/kiosk/`** | `domain-truth.md`, `contracts/orders-kiosk-kds.md`, `lessons/gotchas.md` | Skill `tablet-ui` |
| **Tocar `/kitchen`, `/board` o SSE `/api/realtime`** | `domain-truth.md`, `contracts/orders-kiosk-kds.md`, `lessons/gotchas.md` | Skill `kds-engineer` |
| **Tocar `/admin`, `/finance`, `/rate` o `/recipes`** | `domain-truth.md`, `lessons/gotchas.md` (+ `contracts/<modulo>.md` cuando exista) | `types/`, `app/api/<modulo>/` |
| **Pruebas de concurrencia / resiliencia** | `contracts/orders-kiosk-kds.md`, `lessons/gotchas.md` | Skill `reliability-tester` |
| **Cerrar una feature o refactor** | `PROTOCOL.md` | Skill `brain-learning-loop` |

## Inventario (`.agents/brain/`)

- **`domain-truth.md`** — Todos los módulos: tablas reales (`CURRENT_SCHEMA_VERSION = 8`), 12 páginas, 15 API routes, constantes de negocio y `<TicketTimer />`.
- **`contracts/`** — Contratos 1:1 creados bajo demanda por dominio:
  - `orders-kiosk-kds.md` *(activo)* — cubre `kiosk` → `POST /api/orders` → DB → SSE → `kitchen`.
  - Pendientes *(crear solo al modificar el módulo)*: `admin.md`, `finance.md`, `ratings.md`, `recipes.md`, `board.md`.
- **`decisions/0001-brain-and-skills-architecture.md`** — Por qué `AGENTS.md` + `skills/` + `.agents/brain/` (sin `.agents/agents/` ni `.agents/roles/`).
- **`lessons/gotchas.md`** — Baseline congelado (`RATCHET_BASELINE`), trampas reales y deuda técnica activa.
- **`specs/active.md`** — Estado actual de `dev` y foco paralelo en curso.
- **`PROTOCOL.md`** — Permisos, Learning Loop y dietas estrictas de tamaño.

## Referencias externas (no duplicar aquí)

- Invariantes globales y tabla de skills: `AGENTS.md` (raíz)
- Gate anti-monolito: `scripts/check-modularity.mjs` (`npm run check:modularity`)
- Vista pública del repo: `README.md` (raíz)
- Diagramas SVG de `docs/bloques/`: skill `bloque-guide`
- Tablero Trello `Bristo OS`: skill `trello-board`
