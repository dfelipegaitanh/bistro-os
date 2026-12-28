// ============================================================================
// lib/admin/metrics.ts — Pure Admin Product Patch Validation & Daily KPI Helpers
// ============================================================================

import type { OrderStatus } from '../../types/domain.ts';
import type { RatingsSummary } from '../ratings/ratings.ts';

export interface AdminProductPatch {
  is_available?: boolean;
  base_price?: number;
}

export interface AdminProductPatchValidation {
  valid: boolean;
  patch?: AdminProductPatch;
  error?: string;
}

export interface AdminTopProduct {
  product_id: string;
  product_name: string;
  category_id: string;
  units_sold: number;
  revenue_cad: number;
}

export interface AdminDailyMetrics {
  sales: {
    served_cad: number;
    active_cad: number;
    total_cad: number;
    combo_discounts_cad: number;
  };
  orders: {
    total: number;
    non_cancelled: number;
    active: number;
    served: number;
    cancelled: number;
  };
  avg_ticket_cad: number;
  avg_prep_minutes: number | null;
  top_products: AdminTopProduct[];
  ratings?: RatingsSummary;
}

export interface RawOrdersAggregateRow {
  served_sales_cad?: string | number | null;
  active_sales_cad?: string | number | null;
  combo_discounts_cad?: string | number | null;
  active_count?: string | number | null;
  served_count?: string | number | null;
  cancelled_count?: string | number | null;
  avg_prep_minutes?: string | number | null;
}

export interface RawTopProductRow {
  product_id: string;
  product_name: string;
  category_id: string;
  units_sold?: string | number | null;
  revenue_cad?: string | number | null;
}

export interface AdminMetricOrderSample {
  id: string;
  status: OrderStatus;
  total_amount: number;
  combo_discount: number;
  created_at: string;
  updated_at: string;
  served_at?: string | null;
}

export interface AdminMetricItemSample {
  order_id: string;
  product_id: string;
  product_name: string;
  category_id: string;
  quantity: number;
  subtotal: number;
}

const ACTIVE_STATUSES = new Set<OrderStatus>(['PENDING', 'IN_PREP', 'READY']);

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function toSafeNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function toSafeInt(value: string | number | null | undefined): number {
  return Math.max(0, Math.trunc(toSafeNumber(value)));
}

/**
 * Strictly validates the body of PATCH /api/admin/products/[id].
 * Requires at least one of:
 * - is_available: boolean
 * - base_price: finite number >= 0 (rounded to 2 decimal places)
 */
export function validateAdminProductPatch(body: unknown): AdminProductPatchValidation {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object' };
  }

  const record = body as Record<string, unknown>;
  const hasAvailable = Object.prototype.hasOwnProperty.call(record, 'is_available') && record.is_available !== undefined;
  const hasPrice = Object.prototype.hasOwnProperty.call(record, 'base_price') && record.base_price !== undefined;

  if (!hasAvailable && !hasPrice) {
    return {
      valid: false,
      error: 'At least one of is_available or base_price must be provided',
    };
  }

  const patch: AdminProductPatch = {};

  if (hasAvailable) {
    if (typeof record.is_available !== 'boolean') {
      return { valid: false, error: 'is_available must be a boolean' };
    }
    patch.is_available = record.is_available;
  }

  if (hasPrice) {
    if (typeof record.base_price !== 'number' || !Number.isFinite(record.base_price)) {
      return { valid: false, error: 'base_price must be a finite number' };
    }
    if (record.base_price < 0) {
      return { valid: false, error: 'base_price must be greater than or equal to 0' };
    }
    patch.base_price = round2(record.base_price);
  }

  return { valid: true, patch };
}

/**
 * Normalizes aggregate SQL rows (separate orders aggregate + top 5 items aggregate)
 * into a clean AdminDailyMetrics payload.
 */
export function normalizeAdminDailyMetrics(
  ordersRow: RawOrdersAggregateRow | null | undefined,
  topProductRows: RawTopProductRow[] = []
): AdminDailyMetrics {
  const servedCad = round2(Math.max(0, toSafeNumber(ordersRow?.served_sales_cad)));
  const activeCad = round2(Math.max(0, toSafeNumber(ordersRow?.active_sales_cad)));
  const totalCad = round2(servedCad + activeCad);
  const comboDiscountsCad = round2(Math.max(0, toSafeNumber(ordersRow?.combo_discounts_cad)));

  const activeCount = toSafeInt(ordersRow?.active_count);
  const servedCount = toSafeInt(ordersRow?.served_count);
  const cancelledCount = toSafeInt(ordersRow?.cancelled_count);
  const nonCancelledCount = activeCount + servedCount;
  const totalOrdersCount = nonCancelledCount + cancelledCount;

  const avgTicketCad = nonCancelledCount > 0 ? round2(totalCad / nonCancelledCount) : 0;

  let avgPrepMinutes: number | null = null;
  if (
    servedCount > 0 &&
    ordersRow?.avg_prep_minutes !== null &&
    ordersRow?.avg_prep_minutes !== undefined &&
    ordersRow?.avg_prep_minutes !== ''
  ) {
    const parsedPrep = Number(ordersRow.avg_prep_minutes);
    if (Number.isFinite(parsedPrep) && parsedPrep >= 0) {
      avgPrepMinutes = round1(parsedPrep);
    }
  }

  const topProducts: AdminTopProduct[] = topProductRows
    .map((row) => ({
      product_id: String(row.product_id),
      product_name: String(row.product_name),
      category_id: String(row.category_id),
      units_sold: toSafeInt(row.units_sold),
      revenue_cad: round2(Math.max(0, toSafeNumber(row.revenue_cad))),
    }))
    .filter((item) => item.units_sold > 0)
    .sort((a, b) => {
      if (b.units_sold !== a.units_sold) return b.units_sold - a.units_sold;
      if (b.revenue_cad !== a.revenue_cad) return b.revenue_cad - a.revenue_cad;
      return a.product_name.localeCompare(b.product_name);
    })
    .slice(0, 5);

  return {
    sales: {
      served_cad: servedCad,
      active_cad: activeCad,
      total_cad: totalCad,
      combo_discounts_cad: comboDiscountsCad,
    },
    orders: {
      total: totalOrdersCount,
      non_cancelled: nonCancelledCount,
      active: activeCount,
      served: servedCount,
      cancelled: cancelledCount,
    },
    avg_ticket_cad: avgTicketCad,
    avg_prep_minutes: avgPrepMinutes,
    top_products: topProducts,
  };
}

/**
 * Pure reference calculator over order + order_item lists (mirrors the two separated SQL queries).
 * Guarantees zero double-counting of order totals/combo_discount across multi-item orders,
 * excludes CANCELLED orders from sales & top products, and computes avg_prep_minutes using
 * COALESCE(served_at, updated_at) - created_at on SERVED orders.
 */
export function computeAdminDailyMetricsFromSamples(
  orders: AdminMetricOrderSample[],
  items: AdminMetricItemSample[]
): AdminDailyMetrics {
  let servedSales = 0;
  let activeSales = 0;
  let comboDiscounts = 0;
  let activeCount = 0;
  let servedCount = 0;
  let cancelledCount = 0;
  let prepMinutesSum = 0;
  let prepSamplesCount = 0;

  const nonCancelledOrderIds = new Set<string>();

  for (const order of orders) {
    if (order.status === 'CANCELLED') {
      cancelledCount += 1;
      continue;
    }

    nonCancelledOrderIds.add(order.id);
    comboDiscounts += Math.max(0, Number(order.combo_discount) || 0);

    if (order.status === 'SERVED') {
      servedCount += 1;
      servedSales += Math.max(0, Number(order.total_amount) || 0);

      const endIso = order.served_at ?? order.updated_at;
      const startMs = Date.parse(order.created_at);
      const endMs = Date.parse(endIso);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
        prepMinutesSum += (endMs - startMs) / 60_000;
        prepSamplesCount += 1;
      }
    } else if (ACTIVE_STATUSES.has(order.status)) {
      activeCount += 1;
      activeSales += Math.max(0, Number(order.total_amount) || 0);
    }
  }

  const productTotals = new Map<string, RawTopProductRow>();
  for (const item of items) {
    if (!nonCancelledOrderIds.has(item.order_id)) continue;
    const existing = productTotals.get(item.product_id);
    if (existing) {
      existing.units_sold = Number(existing.units_sold ?? 0) + Math.max(0, Number(item.quantity) || 0);
      existing.revenue_cad = Number(existing.revenue_cad ?? 0) + Math.max(0, Number(item.subtotal) || 0);
    } else {
      productTotals.set(item.product_id, {
        product_id: item.product_id,
        product_name: item.product_name,
        category_id: item.category_id,
        units_sold: Math.max(0, Number(item.quantity) || 0),
        revenue_cad: Math.max(0, Number(item.subtotal) || 0),
      });
    }
  }

  return normalizeAdminDailyMetrics(
    {
      served_sales_cad: servedSales,
      active_sales_cad: activeSales,
      combo_discounts_cad: comboDiscounts,
      active_count: activeCount,
      served_count: servedCount,
      cancelled_count: cancelledCount,
      avg_prep_minutes: prepSamplesCount > 0 ? prepMinutesSum / prepSamplesCount : null,
    },
    Array.from(productTotals.values())
  );
}
