---
name: trello-board
description: >-
  Project-specific Trello board reference (ARIs, lists, and labels) for the Bristo OS board. Use whenever reading, creating, updating, or moving cards, lists, or tasks in Trello for this repository.
---

# Tablero Trello del Proyecto (`Bristo OS`)

Usar **exclusivamente** el tablero **Bristo OS** como fuente de verdad (no crear tableros nuevos ni usar el Inbox salvo orden explícita del usuario).

> Prerrequisito obligatorio: antes de llamar cualquier tool `trelloRead*`, `trelloWrite*` o `trelloSearch`, cargar la skill `trello-use`.

## Referencia del tablero
- **Nombre:** `Bristo OS`
- **URL:** https://trello.com/b/8YI3jchX/bristo-os
- **Board ARI:** `ari:cloud:trello::board/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc237821`
- **Short link:** `8YI3jchX`
- **Workspace ARI:** `ari:cloud:trello::workspace/60c12c4bad942d66ca2b2ecb`

## Listas base
| Lista | List ARI |
| --- | --- |
| `En progreso` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b330fccc8827b8d48d48697` |
| `Bloqueado` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b387fd0082accfe06ad7632` |
| `Core & Fixes` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b330fcbe4d4c7c86721716b` |
| `Recibos & WhatsApp` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b34489252d8ef29be957289` |
| `Producción & Pro` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b34489290a0d5be51303bf8` |
| `Diferenciadores` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b344893ae121bfad31176aa` |
| `Seguridad` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b3312e3267dc9bd75d62c74` |
| `Hecho` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b330fccc433af587f069550` |

## Etiquetas creadas
- `Seguridad` (rojo): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fcd2b3ff46533978e8f`
- `P0 · Urgente` (rojo): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc23782e`
- `P1 · Alto` (naranja): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc23782d`
- `P2 · Medio` (amarillo): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc23782c`
- `P3 · Moat` (verde): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc23782b`
- `Recibos & WS` (azul): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc237830`
- `Infra & Ops` (morado): `ari:cloud:trello::label/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc23782f`

## Convenciones de uso
1. Usar siempre ARIs (no URLs ni short links en operaciones de escritura).
2. Si el tablero cambió de listas o etiquetas en Trello, refrescar con `trelloReadList` (`list_by_board`) o `trelloReadBoard` (`list_labels`) antes de escribir y actualizar este archivo.
3. Para bugs o riesgos críticos, incluir archivo(s) afectado(s), impacto y pasos de solución concretos en la descripción de la tarjeta.
