---
name: bloque-guide
description: Creates or updates visual dark-mode SVG flow diagrams in docs/bloques/assets/ for docs/bloques/*.md summaries (replacing Mermaid and ASCII diagrams). Trigger whenever creating, updating, or auditing block or historical flow documentation in docs/bloques/.
---

# Bloque Guide — Bistro OS (Diagramas de flujo SVG en modo oscuro)

Skill del repositorio **Bistro OS** (adaptado del estándar de `pr-guide`). Todo archivo en `docs/bloques/*.md` debe representar su flujo principal con un **diagrama SVG en modo oscuro** guardado en `docs/bloques/assets/`, nunca con bloques ```` ```mermaid ```` ni diagramas ASCII/Unicode.

---

## 1. Ubicación y nomenclatura

- **Documento Markdown:** `docs/bloques/<id>_<slug>.md` (ej. `bloque-01_precios-idempotencia.md`, `hist-01_arquitectura-y-kds.md`).
- **Diagrama SVG:** `docs/bloques/assets/<id>-flow.svg` (ej. `bloque-01-flow.svg`, `hist-01-flow.svg`).
- **Embebe con ruta relativa:**
  ```markdown
  ![Mapa de flujo — <Título del bloque>](./assets/<id>-flow.svg)
  ```
- **Prohibido:** bloques ```` ```mermaid ```` y diagramas ASCII/Unicode (`┌`, `│`, `─`, etc.).

---

## 2. Fuente de verdad (cero datos inventados)

Antes de generar o actualizar un diagrama:
1. Lee los documentos de commits enlazados en `docs/commits/` o los archivos reales en disco.
2. Verifica cada ruta, endpoint, evento SSE o tabla que aparezca en un nodo o etiqueta.

---

## 3. Reglas estrictas de enlaces

- **Prohibido `file://`** dentro de `docs/bloques/` y `docs/commits/`.
- **Solo rutas relativas** (ej. `../commits/...`, `../../lib/...`, `../../app/...`, `./assets/<id>-flow.svg`).
- **Prohibido `#L...` en la URL.** Si citas líneas, ponlas en texto plano al lado.

---

## 4. Generación y validación del diagrama SVG

Usa [scripts/render-flow-svg.mjs](./scripts/render-flow-svg.mjs):

- **Paleta fija (modo oscuro):**
  - Canvas: `#141414`, borde `#262626`, `rx="14"`
  - Nodo normal: `#212121`, borde `#3a3a3a`, `rx="5"`
  - Nodo clave/destino (`accent: true`): `#182426`, borde `#2c5a5c`
  - Pill de etiqueta en flecha: `#181818`, borde `#303030`, `rx="4"`, texto `#b8b8b8`
  - Texto título: `#f5f5f5` (`13px`, `600`); subtítulo: `#a3a3a3` (`11px`, `400`)
  - Flechas ortogonales: `#737373` (`stroke-width="1.3"`), punta `#a3a3a3`. Cuando un nodo se divide en varios hijos, saca un **único bus central** (evita flechas paralelas pegadas).
- El script ejecuta automáticamente `assertBounds()` y `assertNoOverlaps()` (`pad = 6px`) antes de escribir el SVG.
- **Inspección visual obligatoria:** renderiza el SVG a PNG en un directorio temporal con **Chrome headless** (`--headless=new --disable-gpu --screenshot=<png> --window-size=<w>,<h> file://<svg>`) y revísalo con `read_file`.

---

## 5. Verificación final

Ejecuta el validador incluido:

```bash
node .agents/skills/bloque-guide/scripts/verify-bloque-guides.mjs
```

Debe terminar con `Errors: 0` (0 bloques ` ```mermaid `, 0 diagramas ASCII, 0 `file://`, 0 `#L`, todos los links relativos e imágenes `./assets/*.svg` existentes en disco y no ignorados por Git).

## 6. Control de versiones

No ejecutar `git commit`, `git push` ni `git tag` sin orden explícita del usuario. Dejar los cambios listos en el working tree para revisión.
