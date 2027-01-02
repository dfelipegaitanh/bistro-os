---
name: brain-learning-loop
description: >-
  Updates .agents/brain/ after completing a feature, bugfix, or structural refactor in Bistro OS.
  Use at the end of a task once tests, TypeScript check, and check:modularity pass so contracts,
  domain-truth, gotchas, and specs/active.md never drift from the real codebase.
---

# Brain Learning Loop — Bistro OS

Ejecutar al cerrar cualquier feature, fix relevante o refactor estructural (tras `npm test`, `npx tsc --noEmit` y `npm run check:modularity` en verde).

## Pasos

1. **Revisar evidencia real:** inspeccionar `git diff --stat` y cualquier discrepancia reportada durante la implementación o auditoría.
2. **Sincronizar `domain-truth.md`:** actualizar solo si cambiaron tablas/migraciones, `CURRENT_SCHEMA_VERSION`, rutas (`app/**/page.tsx`), endpoints (`app/api/**/route.ts`), constantes (`COMBO_DISCOUNT_CAD`, `MAX_ITEM_NOTE_LENGTH`), `<TicketTimer />` o comandos de `package.json`.
3. **Sincronizar `contracts/`:** confirmar que cada campo de `types/domain.ts`, payload API y evento SSE coincide 1:1 con el código final. Si se trabajó en un dominio nuevo complejo (`/finance`, `/admin`, `/recipes`), crear su contrato (< 150 líneas) y enlazarlo en `INDEX.md`.
4. **Registrar ADR si hubo decisión estructural:** crear `.agents/brain/decisions/NNNN-<slug>.md` (< 25 líneas: `Estado`, `Contexto`, `Decisión`, `Consecuencias`) y registrarlo en `INDEX.md`.
5. **Actualizar `lessons/gotchas.md`:** sumar 1–3 líneas por cada trampa repetible o alerta/deuda nueva; **borrar** ítems ya resueltos en código (incluido si un archivo bajó del `RATCHET_BASELINE`).
6. **Actualizar `specs/active.md`:** marcar lo completado y dejar claro el foco siguiente.

## Guardrails

- Respetar las dietas de tamaño de `.agents/brain/PROTOCOL.md`.
- **Código gana:** nunca dejar en el Brain un comportamiento distinto al código real.
- **Cero secretos:** jamás copiar valores de `.env` o tokens.
- Evaluar en paralelo si también corresponde actualizar `README.md` según `AGENTS.md` sección 3 (el Brain no reemplaza al `README.md`).
