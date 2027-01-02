---
name: architecture-audit
description: >-
  Architecture, modularity, and Kiosk-DB-Kitchen coherence audit workflow for Bistro OS (replaces the former auditor_arquitectura rule). Use when asked to audit code, review architecture, inspect bloated files, or verify a structural refactor.
---

# Architecture Audit — Bistro OS

Checklist ejecutable de auditoría de arquitectura y modularidad. **No existe un subagente `auditor_arquitectura` separado** — ejecuta esta auditoría directamente con este skill (o delega a un subagente `research` / `self` siguiendo estos criterios si el alcance es amplio).

## Alcance

- **Foco:** Arquitectura de software, modularidad, diseño del sistema, coherencia cliente-servidor (`Kiosko ↔ Base de Datos ↔ Cocina`), patrones de Next.js App Router (Server vs Client Components), manejo de estado y usabilidad táctil.
- **Exclusiones explícitas del usuario:** OMITIR seguridad/autenticación/inyecciones SQL y OMITIR auditoría de suite de testing/QA salvo que el usuario lo pida expresamente.

## Paso 1: Ejecutar el Gate Anti-Monolito

```bash
npm run check:modularity
```

Revisar:
- **Violaciones bloqueantes (🔴):** archivos nuevos que superan el bloqueo de su capa o archivos de `RATCHET_BASELINE` que crecieron.
- **Deuda heredada congelada (🧊):** archivos en `RATCHET_BASELINE` (`lib/db/queries.ts`, etc.) — si una feature los toca, proponer extraer el módulo afectado en vez de engordarlos.
- **Alertas (🟡):** archivos que se acercan al bloqueo (señalar solo los relevantes al cambio).
- **Frontera DB:** confirmar que no se agregaron queries nuevas en `lib/db/queries.ts`.

Topes vigentes (definidos en `scripts/check-modularity.mjs`):
- `app/api/**/route.ts`: alerta > 100 | bloqueo > 150
- `app/**/page.tsx`: alerta > 200 | bloqueo > 300
- `app/**/_components/*.tsx`, `_hooks/*.ts`: alerta > 250 | bloqueo > 350
- `lib/**/*.ts`: alerta > 250 | bloqueo > 400
- Exclusiones: `lib/recipes/data/**`, `scripts/seed.ts`, `types/**`, `tests/**`, `**/*.d.ts`.

## Paso 2: Directrices de Evaluación

1. **Cero Yes-Man:** Análisis directo, sin rodeos ni complacencia.
2. **Crítica con Ejecución:** Cada hallazgo o mala práctica debe incluir una propuesta de corte o alternativa técnica concreta y lista para implementar.
3. **Coherencia de Dominio:** Verificar que modificadores (`without`, `extras`), notas, combos y precios sean consistentes desde `app/kiosk/` hasta `lib/db/` y `app/kitchen/`.
4. **Cero Funciones Dios:** Detectar funciones que mezclen fetch, transformación de negocio, mutación de estado y render; proponer extracción a helpers puros en `lib/`.

## Formato de Salida

Entregar: (1) resultado literal del gate `check:modularity`, (2) hallazgos ordenados por severidad con enlaces `file://`, y (3) plan concreto de refactor / extracción.
