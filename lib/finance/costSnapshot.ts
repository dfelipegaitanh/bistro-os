// ============================================================================
// lib/finance/costSnapshot.ts — Pure Historical COGS Snapshot Helper
// ============================================================================

import type { ExtraOption } from '../kiosk/cart.ts';

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Parses a nullable DB numeric value (`products.unit_cost` / `unit_cost_snapshot`).
 * Strictly preserves `null` so missing costs never masquerade as $0 (100% margin).
 */
export function parseNullableCost(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return round2(num);
}

/**
 * Computes the immutable `order_items.unit_cost_snapshot` at order creation time.
 * - If `productUnitCost` is null/undefined, returns `null` (cost pending — never fakes 100% margin).
 * - Otherwise adds any explicitly defined `extra.unitCost` values (never invents costs).
 */
export function computeUnitCostSnapshot(
  productUnitCost: unknown,
  extras: Pick<ExtraOption, 'unitCost'>[] = []
): number | null {
  const baseCost = parseNullableCost(productUnitCost);
  if (baseCost === null) {
    return null;
  }

  let total = baseCost;
  for (const extra of extras) {
    if (typeof extra.unitCost === 'number' && Number.isFinite(extra.unitCost) && extra.unitCost >= 0) {
      total += extra.unitCost;
    }
  }

  return round2(total);
}
