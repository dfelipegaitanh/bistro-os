# Regla de Tablero Trello del Proyecto (`Bristo OS`)

Cuando en este repositorio se pida leer, crear, actualizar o mover tarjetas, listas o tareas en **Trello**, se debe usar **exclusivamente** el tablero **Bristo OS** como fuente de verdad (no crear tableros nuevos ni usar el Inbox salvo que el usuario lo pida explícitamente).

## Referencia del tablero
- **Nombre:** `Bristo OS`
- **URL:** https://trello.com/b/8YI3jchX/bristo-os
- **Board ARI:** `ari:cloud:trello::board/workspace/60c12c4bad942d66ca2b2ecb/6b330fc4c818bdb6dc237821`
- **Short link:** `8YI3jchX`
- **Workspace ARI:** `ari:cloud:trello::workspace/60c12c4bad942d66ca2b2ecb`

## Listas base
| Lista | List ARI |
| --- | --- |
| `Seguridad (Auditoría)` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b3312e3267dc9bd75d62c74` |
| `Backlog · Recibos & WhatsApp` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b34489252d8ef29be957289` |
| `Backlog · Producción & Pro` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b34489290a0d5be51303bf8` |
| `Backlog · Diferenciadores (Moat)` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b344893ae121bfad31176aa` |
| `Por hacer` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b330fcbe4d4c7c86721716b` |
| `En progreso` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b330fccc8827b8d48d48697` |
| `En revisión` | `ari:cloud:trello::list/workspace/60c12c4bad942d66ca2b2ecb/6b330fccd9991e40d318d78a` |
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
1. Antes de llamar cualquier tool `trelloRead*`, `trelloWrite*` o `trelloSearch`, cargar la skill `trello-use`.
2. Usar siempre ARIs (no URLs ni short links en operaciones de escritura).
3. Si el tablero cambió de listas o etiquetas en Trello, refrescar con `trelloReadList` (`list_by_board`) o `trelloReadBoard` (`list_labels`) antes de escribir y mantener esta tabla actualizada.
4. Para bugs o riesgos críticos, incluir archivo(s) afectado(s), impacto y pasos de solución concretos en la descripción de la tarjeta.
