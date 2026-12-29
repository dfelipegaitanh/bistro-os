# Hist-01 — Arquitectura Base, Explorador BD, Pivote Fast-Casual y Persistencia KDS

- **Rama:** `main`
- **Serie:** Documentación histórica (commits en `main` previos a la rama `innovations`)
- **Rango cubierto:** `f6b08b4` → `ba25584` (3 commits clave documentados a nivel código)

---

## 1. Visión global del bloque

Este bloque histórico resume cómo Bistro OS encontró su arquitectura definitiva en PostgreSQL/PGlite + Next.js App Router:

1. **Visibilidad inmediata sobre la BD (`fa6f342`):** incorporó `/db` y `/api/db/query` para inspeccionar tablas y correr SQL directo contra PGlite embebido sin herramientas externas.
2. **Pivote a Fast-Casual puro (`026038d`):** eliminó el prototipo `v1` de mesas, cuentas divididas y modificadores relacionales complejos, dejando un núcleo limpio de 4 tablas (`categories`, `products`, `orders`, `order_items`), slugs semánticos en CAD, Kiosko e idempotencia por UUID.
3. **Persistencia real de modificadores y KDS desacoplado (`ba25584`):** llevó exclusiones, extras y combos padre-hijo (`combo_parent_id`) a PostgreSQL (`Schema v2`), y aisló el reloj por ticket en `<TicketTimer />` para eliminar re-renders globales cada segundo en `/kitchen`.

---

## 2. Cómo se conectan los commits entre sí

```mermaid
flowchart LR
    DB["fa6f342\nExplorador /db +\n/api/db/query"] -->|"Base observable en PGlite"| PIVOT["026038d\nPivote Fast-Casual\n(4 tablas + SSE + Kiosk/KDS)"]
    PIVOT -->|"orders & order_items\ncon idempotency_key"| PERSIST["ba25584\nSchema v2: modifiers JSONB,\ncombo_parent_id + TicketTimer"]
```

- `fa6f342` habilitó la auditoría directa de datos en `/db` desde el primer día.
- `026038d` definió el contrato mínimo de órdenes (`createOrderAtomic`, `eventHub` SSE y KDS) sobre el que todo el sistema siguió creciendo.
- `ba25584` cerró el hueco entre el carrito del kiosko y la cocina al guardar la estructura completa de cada combo y sus personalizaciones en BD.

---

## 3. Tabla de commits del bloque

### Commits documentados (código sustancial)

| Hash | Fecha | Resumen | Documentación |
| :--- | :--- | :--- | :--- |
| `fa6f342` | `2026-11-06_20-00` | Explorador PostgreSQL interactivo y consola SQL en `/db` (`/api/db/query`). | [2026-11-06_20-00_fa6f342.md](../commits/2026-11-06_20-00_fa6f342.md) |
| `026038d` | `2026-11-06_20-21` | Pivote radical a Fast-Casual Kiosk & KDS: borra `v1` (`-7.119` líneas) y poda BD a 4 tablas. | [2026-11-06_20-21_026038d.md](../commits/2026-11-06_20-21_026038d.md) |
| `ba25584` | `2026-12-23_13-01` | Migración a Schema v2 (`modifiers`, `notes`, `combo_parent_id`, `combo_discount`) y extracción de `TicketTimer`. | [2026-12-23_13-01_ba25584.md](../commits/2026-12-23_13-01_ba25584.md) |

### Commits históricos menores omitidos como archivo individual
- `f6b08b4`, `fe10f95`, `938fb4b`, `c384699` (`2026-11-06`): prototipo inicial `v1` de mesas y primer seed; todo su código de aplicación fue reemplazado y eliminado en `026038d`.
- `db002a2` (`2026-11-24`): renombrado de rutas `/kiosko` → `/kiosk` y `/cocina` → `/kitchen`.

---

## 4. Tests y verificación

- Al cierre de esta etapa histórica (`ba25584`), la verificación del núcleo BD/KDS/Kiosk descansaba en validación manual sobre PGlite y el compilador TypeScript (`tsc --noEmit`). Las suites unitarias de carrito/idempotencia e integración HTTP se incorporarían luego en la rama `innovations` (Bloques 1 y 6).

---

## 5. Estado general al cierre

- Esquema de BD en **v2** con migraciones incrementales idempotentes en [`lib/db/index.ts`](../../lib/db/index.ts).
- Flujo completo de órdenes con idempotencia, extras, exclusiones y combos padre-hijo persistidos en PostgreSQL y visibles en `/kitchen`.
