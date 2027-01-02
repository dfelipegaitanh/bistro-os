# Bistro OS — Instrucciones de Agentes (`AGENTS.md`)

Reglas siempre activas para **Bistro OS** (Next.js App Router + TypeScript + PostgreSQL/PGlite). Para contexto de dominio, contratos y trampas conocidas, **entra primero por `.agents/brain/INDEX.md`** (carga selectiva). Para procedimientos por dominio, carga el skill correspondiente en `.agents/skills/`.

---

## 1. Gate Anti-Monolito (Obligatorio en cambios de código)

Antes de dar por cerrado un cambio estructural, feature o refactor, ejecuta:

```bash
npm run check:modularity
```

| Capa / Patrón | Alerta (🟡) | Bloqueo (🔴) | Frontera de responsabilidad |
| :--- | :---: | :---: | :--- |
| `app/api/**/route.ts` | > 100 | > 150 | Delgado: parsear, validar, delegar a `lib/`, responder. |
| `app/**/page.tsx` | > 200 | > 300 | Solo composición de vista; estado y efectos en `_hooks/` o `lib/`. |
| `app/**/_components/*.tsx`, `_hooks/*.ts` | > 250 | > 350 | Un componente o hook enfocado; dividir si mezcla sub-vistas o cálculo pesado. |
| `lib/**/*.ts` | > 250 | > 400 | Un dominio por archivo y funciones puras con responsabilidad única. |

- **Exclusiones:** `lib/recipes/data/**`, `scripts/seed.ts`, `types/**`, `tests/**`, `**/*.d.ts`.
- **Frontera DB (`lib/db/`):** Prohibido seguir engordando `lib/db/queries.ts` (congelado en el baseline). Toda query nueva va en un módulo por dominio (`lib/db/<dominio>.ts`).
- **Modo Ratchet:** Los monolitos heredados viven en `RATCHET_BASELINE` dentro de `scripts/check-modularity.mjs`. No pueden **crecer**. Cualquier archivo nuevo sobre el tope de bloqueo o archivo del baseline que sume líneas rompe el gate.

---

## 2. Protección de Ramas (`dev` → PR → `main`)

- Desarrollar exclusivamente en `dev` o en ramas feature salidas de `dev`.
- **Prohibido** hacer `git commit` o `git push` directo a `main` (el hook `.githooks/pre-commit` y `.githooks/pre-push` lo bloquean). Mantener activo `git config core.hooksPath .githooks`.
- **No hacer `git commit` ni `git push` sin orden explícita** del usuario en el turno actual; dejar los cambios en el working tree.

---

## 3. Sincronización Automática de `README.md`

Actualiza únicamente las secciones afectadas de `README.md` (en inglés, verificando números, rutas y scripts contra el código real) dentro de la misma tarea cuando cambien:
- Rutas (`app/**/page.tsx`), endpoints (`app/api/**/route.ts`) o contratos públicos (`types/domain.ts`, `types/recipes.ts`).
- Esquema DB (`lib/db/schema.sql`), `CURRENT_SCHEMA_VERSION`, `lib/db/seed.sql` o conteos de categorías/platos/bases/assets (`public/images/`).
- Reglas de negocio clave (combos, modificadores, restricciones dietarias, umbrales de `<TicketTimer />`).
- Scripts en `package.json`, dependencias clave o arquitectura de agentes (`AGENTS.md` / `.agents/skills/`).

No tocar `README.md` por ajustes cosméticos de CSS, copy menor, typos o refactors internos que no cambien contratos ni conteos. Al editarlo, reportar en una sola línea qué sección se actualizó.

---

## 4. Diagramas de Flujo en `docs/`

Toda documentación de bloques o flujos en `docs/bloques/` y `docs/commits/` **no** puede usar `mermaid`, diagramas ASCII/Unicode, `file://` ni anclas `#L...`. Cargar el skill `bloque-guide` para generar SVGs oscuros validados.

---

## 5. Enrutamiento de Skills (`.agents/skills/`)

| Área / Tarea | Skill a cargar |
| :--- | :--- |
| Esquema SQL, migraciones, `lib/db/`, contratos en `types/` | `db-architect` |
| UI táctil del kiosko (`app/kiosk/`), carrito (`lib/kiosk/`) | `tablet-ui` |
| Pantalla de cocina / KDS (`app/kitchen/`), SSE, `<TicketTimer />` | `kds-engineer` |
| Pruebas de concurrencia, doble envío, resiliencia y QA | `reliability-tester` |
| Auditorías de arquitectura, modularidad y coherencia Kiosko↔DB↔Cocina | `architecture-audit` |
| Diagramas SVG en `docs/bloques/` y validación de `docs/` | `bloque-guide` |
| Leer, crear o mover tarjetas en Trello (`Bristo OS`) | `trello-board` |
| Cerrar una feature, fix o refactor (sincronizar `.agents/brain/`) | `brain-learning-loop` |

## 6. Memoria Operativa (`.agents/brain/`)

- Hechos de dominio, contratos entre capas/módulos (órdenes, kiosko, cocina/board, admin, finanzas, ratings, recetas, DB), ADRs, deuda congelada y foco activo viven en `.agents/brain/` (ver `.agents/brain/INDEX.md` y `.agents/brain/PROTOCOL.md`).
- **Código gana:** no duplicar tablas, umbrales ni constantes dentro de los `SKILL.md`; si algo diverge del código real, se actualiza el Brain en la misma tarea.
