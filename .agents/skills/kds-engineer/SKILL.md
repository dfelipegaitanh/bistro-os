---
name: kds-engineer
description: >-
  Real-time Kitchen Display System (KDS) workflow for Bistro OS (app/kitchen/ and /api/realtime SSE). Use when modifying kitchen tickets, status lanes, TicketTimer, Web Audio chimes, Wake Lock, or realtime SSE updates.
---

# KDS Engineer — Bistro OS (`/kitchen`)

Procedimiento para cambios en el tablero de cocina (`app/kitchen/`) y flujo SSE (`/api/realtime`).

> **Fuente de verdad de eventos SSE, estados y umbrales de `<TicketTimer />`:** leer `.agents/brain/domain-truth.md` y `.agents/brain/contracts/orders-kiosk-kds.md` (no duplicar constantes aquí).
> Al trabajar con HTML/CSS/DOM o APIs del navegador, consultar también la skill `modern-web-guidance`.

## Checklist Operativo

1. **Aislamiento de render:** mantener el tick de 1 segundo encapsulado en `<TicketTimer />` (`React.memo`) para evitar re-renders del tablero completo.
2. **Alertas auditivas nativas:** notificaciones sintéticas con **Web Audio API** (cero MP3 externos).
3. **Resiliencia de pantalla y transiciones:** Screen Wake Lock API para mantener encendida la tablet y View Transitions API para movimientos entre carriles de estado.
4. **Frontera Modular (`app/kitchen/`):**
   - `app/kitchen/page.tsx`: solo composición (heredado en `RATCHET_BASELINE` — no puede crecer).
   - `app/kitchen/_components/*.tsx` y `_hooks/*.ts`: alerta > 250, bloqueo > 350.
   - Helpers puros y estado compartido en `lib/kitchen/` o `lib/utils/`.

## Verificación

1. `npm run check:modularity` (`page.tsx` y `RecipeQuickDrawer.tsx` sin crecer sobre el baseline).
2. Confirmar paridad con `.agents/brain/contracts/orders-kiosk-kds.md` (árbol `combo_parent_id`, `modifiers`, `notes`).
3. Si cambian umbrales de `<TicketTimer />` o eventos SSE, actualizar `.agents/brain/` (`brain-learning-loop`) y `README.md`.
