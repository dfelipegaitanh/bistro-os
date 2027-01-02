# Protocolo Operativo del Brain — Bistro OS

## 1. Principio rector
- **`.agents/brain/` es memoria de referencia bajo demanda** (no autodescubrimiento de Antigravity). Se entra siempre por `.agents/brain/INDEX.md`.
- **Código gana:** ante cualquier contradicción entre el Brain y el código/BD real, el código es la verdad inmediata y el Brain se corrige en el mismo cambio.
- **Cero secretos:** prohibido guardar valores de `.env`, credenciales o tokens en `.agents/brain/`.

## 2. Propiedad y escritura
- **Hechos de dominio** (tablas, rutas, constantes, umbrales, contratos 1:1) viven **aquí** en `.agents/brain/` — **no** duplicarlos dentro de `.agents/skills/*/SKILL.md`.
- Los **skills** contienen únicamente procedimientos, checklists y fronteras por capa.
- En flujos con subagentes, solo el agente principal/coordinador edita `.agents/brain/`; los workers solo reportan *"Candidatos para el Brain"* en su resumen final.

## 3. Límite claro con `README.md`
- **`README.md`:** vista pública concisa del repositorio (en inglés), sincronizada según `AGENTS.md` sección 3.
- **`.agents/brain/`:** memoria operativa interna para agentes (contratos, ADRs, trampas reales, foco activo).

## 4. Dietas estrictas (anti-podredumbre)
| Archivo | Tope | Acción si se pasa |
| :--- | :---: | :--- |
| `INDEX.md` | `< 80` líneas | Podar enlaces obsoletos |
| `domain-truth.md` | `< 150` líneas | Extraer detalle de módulo a `contracts/` |
| `contracts/<dominio>.md` | `< 150` líneas | Dividir por subdominio |
| `lessons/gotchas.md` | `< 120` líneas | Borrar deuda ya saldada |
| `decisions/NNNN-*.md` | `< 25` líneas | Un ADR = una decisión concisa |
| `specs/active.md` | `< 80` líneas | Reemplazar estado completado |

## 5. Learning Loop (cierre de tarea)
Al cerrar una feature o refactor (tras `npm test`, `npx tsc --noEmit` y `npm run check:modularity` en verde), ejecutar `.agents/skills/brain-learning-loop/SKILL.md`.
