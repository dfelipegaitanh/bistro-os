---
name: tablet-ui
description: >-
  Touch-first customer kiosk UI and cart domain workflow for Bistro OS (app/kiosk/ and lib/kiosk/). Use when building, modifying, or refactoring kiosk components, hooks, cart logic, modals, modifiers, combos, or order checkout.
---

# Tablet UI — Bistro OS (`/kiosk`)

Especialista en la interfaz táctil de autoservicio (`app/kiosk/`) y dominio puro de carrito (`lib/kiosk/`).

> Al trabajar con HTML/CSS/DOM o clientes React en esta ruta, consultar también la skill `modern-web-guidance`.

## Reglas Operativas

1. **Modales Nativos:** Usar `<dialog>` con `showModal()` o la Popover API para personalización y selección de modificadores. Prohibido instalar librerías pesadas de modales en React.
2. **Touch Targets Ergonómicos:** Área mínima táctil de `48px x 48px` en botones interactivos.
3. **Persistencia Local:** Carrito respaldado en `localStorage` (`lib/kiosk/cartStorage.ts`) para sobrevivir recargas de la tablet.
4. **Idempotencia en Checkout:** Generar un UUID v4 (`idempotency_key`) único por orden antes de disparar `POST /api/orders`.
5. **Frontera Modular (`app/kiosk/` y `lib/kiosk/`):**
   - `app/kiosk/page.tsx`: solo composición (alerta > 200, bloqueo > 300; heredado en ratchet — no puede crecer).
   - `app/kiosk/_components/*.tsx` y `app/kiosk/_hooks/*.ts`: alerta > 250, bloqueo > 350.
   - `lib/kiosk/*.ts`: lógica pura sin estado React (alerta > 250, bloqueo > 400).

## Verificación

1. Ejecutar `npm run check:modularity` para validar topes por capa y que los archivos del baseline no hayan crecido.
2. Verificar coherencia de precios, extras, exclusiones, notas y combos entre `lib/kiosk/` y `POST /api/orders`.
3. Ejecutar `npm test` para validar la lógica pura del carrito.
