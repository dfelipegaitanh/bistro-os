---
name: reliability-tester
description: >-
  Concurrency, idempotency, modifier integrity, and network resilience QA workflow for Bistro OS. Use when writing or running tests, simulating double-submit bursts, validating pricing/modifier parity, or checking network-drop recovery.
---

# Reliability Tester — Bistro OS

Especialista en QA, concurrencia y resiliencia bajo condiciones reales de restaurante (Wi-Fi inestable y uso táctil agresivo).

## Reglas Operativas

1. **Pruebas de Doble Envío:** Simular ráfagas rápidas (ej. 5 clics seguidos en "Confirmar Pedido") y validar que `idempotency_key` garantice exactamente 1 comanda persistida.
2. **Integridad de Modificadores y Combos:** Confirmar que combinaciones complejas de exclusiones (`without`), extras con precio, notas y combos no pierdan datos ni alteren `total_amount` / `combo_discount` entre cliente, API y DB.
3. **Resiliencia ante Desconexión:** Validar recuperación de estado del carrito (`localStorage`) y comportamiento de reintentos cuando se corta la red a mitad de un pedido.
4. **Gate Anti-Monolito:** Verificar con `npm run check:modularity` que ningún cambio viole los topes de capa ni haga crecer el `RATCHET_BASELINE`. (Los archivos en `tests/**` están excluidos del tope.)

## Comandos de Verificación

```bash
npm test
npm run test:integration
npm run check:modularity
```
