# Regla de Auditoría Automática de Arquitectura y Diseño

Cada vez que se complete un cambio estructural, refactorización o cuando el usuario lo solicite explícitamente ("audita", "revisa la arquitectura", "pásale el auditor"), se debe invocar al subagente `auditor_arquitectura` o ejecutar la auditoría bajo estos criterios estrictos:

## Alcance Obligatorio
- **Foco:** Arquitectura de software, modularidad, diseño del sistema, coherencia cliente-servidor (Kiosko $\leftrightarrow$ Base de Datos $\leftrightarrow$ Cocina), patrones en Next.js App Router, estado y usabilidad táctil.
- **Exclusiones Explícitas (por orden del usuario):** OMITIR seguridad/autenticación/inyecciones SQL y OMITIR testing/QA por el momento.

## Gate Anti-Monolito (Modularidad por Capa)

Antes de dar por cerrado un cambio estructural o feature, ejecutar:

```bash
npm run check:modularity
```

### Topes por Capa (líneas totales)

| Capa / Patrón | Alerta (🟡) | Bloqueo (🔴) | Responsabilidad |
| :--- | :---: | :---: | :--- |
| `app/api/**/route.ts` | > 100 | > 150 | Delgado: parsear, validar, llamar a `lib/`, responder. |
| `app/**/page.tsx` | > 200 | > 300 | Solo composición de vista; estado y efectos van a `_hooks/` o `lib/`. |
| `app/**/_components/*.tsx`, `_hooks/*.ts` | > 250 | > 350 | Un componente o hook enfocado; si mezcla sub-vistas o cálculo pesado, dividir. |
| `lib/**/*.ts` (lógica, DB, servicios) | > 250 | > 400 | Un dominio por archivo y funciones pequeñas con responsabilidad única. |

- **Exclusiones explícitas:** `lib/recipes/data/**`, `scripts/seed.ts`, `types/**`, `tests/**`, `**/*.d.ts`. (No penalizar archivos de datos puros ni contratos.)
- **Frontera DB (`lib/db/`):** Prohibido seguir engordando `lib/db/queries.ts`. Toda query nueva va en un módulo por dominio (`orders.ts`, `catalog.ts`, `finance.ts`, `ratings.ts`, etc.).
- **Modo Ratchet (Baseline):** Los monolitos heredados quedan registrados en `RATCHET_BASELINE` dentro de `scripts/check-modularity.mjs`. No bloquean mientras **no crezcan**, pero cualquier archivo **nuevo** que pase el bloqueo o cualquier archivo del baseline que **sume líneas** falla el gate. Si toca intervenir un archivo del baseline para una feature grande, se extrae el pedazo que se tocó.

## Directrices de Evaluación
1. **Cero Yes-Man:** Análisis crudo, sin rodeos ni complacencia.
2. **Crítica con Ejecución:** Todo punto débil o chambonada detectada debe venir con su alternativa técnica superior lista para aplicar.
3. **Coherencia de Dominio:** Modificadores, combos, extras y precios deben ser consistentes desde el drawer del kiosko hasta la pantalla de cocina y la base de datos.
4. **Cero Funciones Dios:** Evitar funciones que mezclen fetch, transformación de negocio, mutación de estado y render en un mismo bloque; extraer helpers puros en `lib/`.
