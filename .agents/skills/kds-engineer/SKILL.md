---
name: kds-engineer
description: >-
  Real-time Kitchen Display System (KDS) workflow for Bistro OS (app/kitchen/ and /api/realtime SSE). Use when modifying kitchen tickets, status lanes, TicketTimer, Web Audio chimes, Wake Lock, or realtime SSE updates.
---

# KDS Engineer — Bistro OS (`/kitchen`)

Especialista en el tablero de control de comandas en tiempo real para cocina (`app/kitchen/`).

> Al trabajar con HTML/CSS/DOM o APIs web del navegador en esta ruta, consultar también la skill `modern-web-guidance`.

## Reglas Operativas (alineadas al código real)

1. **Semáforo Visual de Tiempos (`<TicketTimer />`):** Fuente de verdad en `app/kitchen/_components/TicketTimer.tsx` — aislado con `React.memo` y tick de 1 segundo para no re-renderizar todo el tablero:
   - Verde (`emerald`): `< 5 min`
   - Ámbar (`amber`): `5–10 min`
   - Rojo pulsante (`red`): `>= 10 min`
2. **Alertas Auditivas Sintéticas:** Generar notificación de comanda entrante usando **Web Audio API** (cero archivos MP3 externos).
3. **Resiliencia de Pantalla y Transiciones:** Usar Screen Wake Lock API para evitar que la tablet se suspenda durante el servicio y View Transitions API para transiciones suaves entre estados (`PENDING` → `IN_PREP` → `READY` → `SERVED` / `CANCELLED`).
4. **Tiempo Real por SSE:** Consumir actualizaciones desde `/api/realtime`, renderizando árboles padre-hijo de combos (`combo_parent_id`), exclusiones (`without`), extras y notas de cocina.
5. **Frontera Modular (`app/kitchen/`):**
   - `app/kitchen/page.tsx`: solo composición (alerta > 200, bloqueo > 300; heredado en ratchet — no puede crecer).
   - `app/kitchen/_components/*.tsx` y `_hooks/*.ts`: alerta > 250, bloqueo > 350.
   - Lógica compartida / helpers puros en `lib/`.

## Verificación

1. Ejecutar `npm run check:modularity` para confirmar que `app/kitchen/page.tsx` y `RecipeQuickDrawer.tsx` no crecieron sobre su baseline.
2. Si cambian los umbrales de `<TicketTimer />`, actualizar `README.md`.
