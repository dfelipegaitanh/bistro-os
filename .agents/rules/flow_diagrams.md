# Regla de Diagramas de Flujo en Documentación

Toda documentación de bloques o flujos en `docs/bloques/` y `docs/commits/` debe seguir el skill `.agents/skills/bloque-guide/SKILL.md`:

- **Prohibido** usar bloques ```` ```mermaid ```` o diagramas ASCII/Unicode (`┌`, `│`, `─`, etc.).
- **Obligatorio** representar los flujos como **SVG en modo oscuro** dentro de `docs/bloques/assets/<id>-flow.svg`, generados con `.agents/skills/bloque-guide/scripts/render-flow-svg.mjs` (`assertBounds()` + `assertNoOverlaps()`) e incrustados con ruta relativa: `![Mapa de flujo — ...](./assets/<id>-flow.svg)`.
- **Links relativos estrictos:** prohibido `file://` y anclas `#L...` dentro de `docs/`.
- **Validación obligatoria:** correr `node .agents/skills/bloque-guide/scripts/verify-bloque-guides.mjs` (`Errors: 0`) e inspeccionar visualmente los SVGs con Chrome headless.
