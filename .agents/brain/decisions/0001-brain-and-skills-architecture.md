# ADR 0001 — Arquitectura `AGENTS.md` + `skills/` + `.agents/brain/`

- **Estado:** Aceptado (`2027-01-02`)
- **Contexto:** Las carpetas previas `.agents/roles/` y `.agents/rules/` eran invisibles o se desincronizaron con el código real (esquema JSONB vs tablas inexistentes, umbrales de `<TicketTimer />`). Además, `lastfm_v3` demostró el valor de un Brain indexado con contratos y Learning Loop, pero usando `.agents/agents/` (no estándar en `agy-customizations`).
- **Decisión:**
  1. `AGENTS.md` (raíz) = invariantes siempre activos y enrutamiento compacto.
  2. `.agents/skills/*/SKILL.md` = procedimientos y checklists bajo demanda (*progressive disclosure*).
  3. `.agents/brain/` = memoria operativa bajo demanda (hechos reales, contratos, gotchas, ADRs, foco activo) con dietas estrictas en todos los archivos.
  4. **Sin** `.agents/agents/`, `.agents/roles/` ni `.agents/hooks.json` (git hooks en `.githooks/` ya protegen `main`).
- **Consecuencias:** Cero carpetas inventadas, cero duplicación entre skills y hechos de dominio, y menor costo de contexto por tarea.
