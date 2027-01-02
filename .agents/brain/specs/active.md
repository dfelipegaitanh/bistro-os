# Active Spec — Bistro OS

- **Rama base de integración:** `dev` (`9e4f480` — `AGENTS.md` + 7 skills estandarizados).
- **Esta rama (`chore/add-brain`):** implementa `.agents/brain/` + skill `brain-learning-loop` en worktree aislado (`/Users/felipegaitan/projects/restaurant-brain`) sin tocar el trabajo en curso.
- **Trabajo paralelo activo:** `feat/kiosk-cart-line-customization` (personalización independiente por unidad `CartLine / lineId` en `/kiosk`, tarjeta Trello `6lofEbl3`).
  - Al mergear `chore/add-brain` → `dev`, integrar `dev` en `feat/kiosk-cart-line-customization` y actualizar `contracts/orders-kiosk-kds.md` si cambia el comportamiento del carrito.
- **Próximo paso sugerido tras cerrar el feature del kiosko:** evaluar si conviene crear `contracts/finance.md` o `contracts/catalog.md` la próxima vez que se toque `/finance` o `/admin`.
