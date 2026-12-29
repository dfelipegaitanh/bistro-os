// ============================================================================
// lib/finance/analytics.ts — Pure Financial Accounting, BCG Matrix, CSV & What-If
// ============================================================================

import {
  DEFAULT_TIMEZONE,
  getPeriodUtcRange,
  parseDateString,
  type UtcPeriodRange,
} from '../utils/timeRange.ts';

export const EXPENSE_CATEGORIES = [
  'arriendo',
  'nomina',
  'servicios',
  'merma',
  'marketing',
  'insumos_extra',
  'otro',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  arriendo: 'Arriendo',
  nomina: 'Nómina',
  servicios: 'Servicios',
  merma: 'Merma',
  marketing: 'Marketing',
  insumos_extra: 'Insumos Extra',
  otro: 'Otro',
};

const EXPENSE_CATEGORY_SET = new Set<string>(EXPENSE_CATEGORIES);

export type MenuMatrixClass = 'star' | 'workhorse' | 'puzzle' | 'dog' | 'pending_cost';

export interface ProductProfitItem {
  product_id: string;
  product_name: string;
  category_id: string;
  category_name: string;
  units_total: number;
  units_solo: number;
  units_combo: number;
  revenue_cad: number; // total revenue for this product (all lines)
  revenue_with_cost_cad: number; // revenue ONLY on lines where unit_cost_snapshot IS NOT NULL
  cogs_cad: number | null; // null if 0 lines have a recorded unit_cost_snapshot
  units_with_cost: number;
  units_pending_cost: number;
  gross_profit_cad: number | null;
  gross_margin_pct: number | null;
  unit_margin_cad: number | null; // gross_profit_cad / units_with_cost
  avg_unit_price_cad: number;
  avg_unit_cost_cad: number | null;
  current_base_price: number;
  current_unit_cost: number | null;
  avg_rating: number | null;
  rating_count: number;
}

export interface MenuMatrixItem extends ProductProfitItem {
  bcg: MenuMatrixClass;
  hint: string;
}

export interface MenuMatrixResult {
  items: MenuMatrixItem[];
  medianVolume: number;
  medianUnitMarginCad: number;
  counts: Record<MenuMatrixClass, number>;
}

export interface WhatIfAdjustments {
  priceDelta?: number; // CAD delta per unit (e.g. +1.00)
  costDeltaPct?: number; // percentage delta on unit cost (e.g. -10 for -10%)
  volumeDeltaPct?: number; // percentage delta on volume (e.g. +5 for +5%)
  targetBcg?: MenuMatrixClass[]; // optional filter (e.g. ['workhorse'])
}

export interface WhatIfSimulationResult {
  baselineRevenueCad: number;
  baselineCogsCad: number;
  baselineGrossProfitCad: number;
  baselineMarginPct: number | null;
  projectedRevenueCad: number;
  projectedCogsCad: number;
  projectedGrossProfitCad: number;
  projectedMarginPct: number | null;
  profitDeltaCad: number;
  revenueDeltaCad: number;
  affectedProductsCount: number;
  skippedPendingCostCount: number;
}

export interface ExpenseInput {
  category: ExpenseCategory;
  description: string;
  amount: number;
  expense_date: string;
}

export interface ExpenseRecord extends ExpenseInput {
  id: string;
  created_at: string;
}

export interface ValidationResult<T> {
  valid: boolean;
  data?: T;
  error?: string;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Generates a concrete actionable recommendation crossing BCG quadrant with customer star rating.
 */
export function computeRatingOpportunityHint(item: {
  bcg: MenuMatrixClass;
  avg_rating: number | null;
  rating_count: number;
}): string {
  const hasSolidRating =
    item.avg_rating !== null && Number.isFinite(item.avg_rating) && item.rating_count >= 3;

  if (item.bcg === 'pending_cost') {
    return 'Costo pendiente: carga unit_cost para calcular margen real (no se asume 100%).';
  }

  if (item.bcg === 'star') {
    if (hasSolidRating && item.avg_rating! < 3.5) {
      return 'Alto margen y venta, pero nota baja: prioriza revisar cocción/temperatura.';
    }
    return hasSolidRating && item.avg_rating! >= 4.5
      ? 'Plato insignia: protégelo en calidad y destácalo en /kiosk.'
      : 'Estrella rentable: mantén estándar y visibilidad en menú.';
  }

  if (item.bcg === 'workhorse') {
    if (hasSolidRating && item.avg_rating! >= 4.5) {
      return 'Alta aceptación y volumen: hay espacio para probar +$0.50 / +$1.00.';
    }
    if (hasSolidRating && item.avg_rating! < 3.5) {
      return 'Mucho volumen con bajo margen y mala nota: revisa receta/gramaje.';
    }
    return 'Alto volumen y margen ajustado: revisa gramaje en /recipes o prueba leve ajuste.';
  }

  if (item.bcg === 'puzzle') {
    if (hasSolidRating && item.avg_rating! >= 4.3) {
      return 'Gran margen y buena nota pero poca venta: empújalo en Combo Criollo.';
    }
    if (hasSolidRating && item.avg_rating! < 3.5) {
      return 'Buen margen pero baja venta y nota floja: mejora presentación o sabor.';
    }
    return 'Oportunidad rentable: promociona con foto destacada o combo sugerido.';
  }

  // dog
  if (hasSolidRating && item.avg_rating! < 3.5) {
    return 'Bajo margen y mala nota: candidato claro a rediseñar o retirar de la carta.';
  }
  if (hasSolidRating && item.avg_rating! >= 4.5) {
    return 'Gusta mucho pero deja poco y se vende poco: reformula costo o reubica.';
  }
  return 'Lastre actual: evalúa rediseñar receta, ajustar precio o retirar.';
}

/**
 * Classifies sold products into the Menu Engineering (BCG) matrix using medians of
 * volume and unit margin CAD across products WITH recorded cost snapshots.
 * Products with missing unit cost remain strictly `pending_cost` (never 100% margin).
 */
export function computeMenuMatrix(products: ProductProfitItem[]): MenuMatrixResult {
  const counts: Record<MenuMatrixClass, number> = {
    star: 0,
    workhorse: 0,
    puzzle: 0,
    dog: 0,
    pending_cost: 0,
  };

  const costedSold = products.filter(
    (p) => p.units_with_cost > 0 && p.unit_margin_cad !== null && Number.isFinite(p.unit_margin_cad)
  );

  const medianVolume = round2(computeMedian(costedSold.map((p) => p.units_with_cost)));
  const medianUnitMarginCad = round2(computeMedian(costedSold.map((p) => p.unit_margin_cad!)));

  const items: MenuMatrixItem[] = products.map((product) => {
    const hasKnownCost =
      product.units_with_cost > 0 &&
      product.unit_margin_cad !== null &&
      Number.isFinite(product.unit_margin_cad);

    let bcg: MenuMatrixClass;
    if (!hasKnownCost) {
      bcg = 'pending_cost';
    } else {
      const highVolume = product.units_with_cost >= medianVolume;
      const highMargin = product.unit_margin_cad! >= medianUnitMarginCad;

      if (highVolume && highMargin) bcg = 'star';
      else if (highVolume && !highMargin) bcg = 'workhorse';
      else if (!highVolume && highMargin) bcg = 'puzzle';
      else bcg = 'dog';
    }

    counts[bcg] += 1;

    return {
      ...product,
      bcg,
      hint: computeRatingOpportunityHint({
        bcg,
        avg_rating: product.avg_rating,
        rating_count: product.rating_count,
      }),
    };
  });

  return {
    items,
    medianVolume,
    medianUnitMarginCad,
    counts,
  };
}

/**
 * Pure in-memory What-If simulator. Evaluates price/cost/volume scenarios strictly
 * on products with known historical cost snapshots (never mutates DB or inputs).
 */
export function simulateWhatIf(
  products: MenuMatrixItem[],
  adjustments: WhatIfAdjustments
): WhatIfSimulationResult {
  const priceDelta = Number.isFinite(adjustments.priceDelta) ? Number(adjustments.priceDelta) : 0;
  const costDeltaPct = Number.isFinite(adjustments.costDeltaPct) ? Number(adjustments.costDeltaPct) : 0;
  const volumeDeltaPct = Number.isFinite(adjustments.volumeDeltaPct) ? Number(adjustments.volumeDeltaPct) : 0;
  const targetSet =
    adjustments.targetBcg && adjustments.targetBcg.length > 0
      ? new Set<MenuMatrixClass>(adjustments.targetBcg)
      : null;

  let baselineRevenue = 0;
  let baselineCogs = 0;
  let projectedRevenue = 0;
  let projectedCogs = 0;
  let affectedProductsCount = 0;
  let skippedPendingCostCount = 0;

  for (const item of products) {
    if (
      item.bcg === 'pending_cost' ||
      item.units_with_cost <= 0 ||
      item.cogs_cad === null ||
      item.avg_unit_cost_cad === null
    ) {
      skippedPendingCostCount += 1;
      continue;
    }

    const baseRev = item.revenue_with_cost_cad;
    const baseCost = item.cogs_cad;
    baselineRevenue += baseRev;
    baselineCogs += baseCost;

    const isTargeted = !targetSet || targetSet.has(item.bcg);
    if (!isTargeted) {
      projectedRevenue += baseRev;
      projectedCogs += baseCost;
      continue;
    }

    affectedProductsCount += 1;
    const baseUnitPrice = baseRev / item.units_with_cost;
    const baseUnitCost = baseCost / item.units_with_cost;

    const nextUnitPrice = Math.max(0, baseUnitPrice + priceDelta);
    const nextUnitCost = Math.max(0, baseUnitCost * (1 + costDeltaPct / 100));
    const nextUnits = Math.max(0, item.units_with_cost * (1 + volumeDeltaPct / 100));

    projectedRevenue += nextUnitPrice * nextUnits;
    projectedCogs += nextUnitCost * nextUnits;
  }

  const baseRevR = round2(baselineRevenue);
  const baseCogsR = round2(baselineCogs);
  const baseProfitR = round2(baseRevR - baseCogsR);
  const baseMargin = baseRevR > 0 ? round1((baseProfitR / baseRevR) * 100) : null;

  const projRevR = round2(projectedRevenue);
  const projCogsR = round2(projectedCogs);
  const projProfitR = round2(projRevR - projCogsR);
  const projMargin = projRevR > 0 ? round1((projProfitR / projRevR) * 100) : null;

  return {
    baselineRevenueCad: baseRevR,
    baselineCogsCad: baseCogsR,
    baselineGrossProfitCad: baseProfitR,
    baselineMarginPct: baseMargin,
    projectedRevenueCad: projRevR,
    projectedCogsCad: projCogsR,
    projectedGrossProfitCad: projProfitR,
    projectedMarginPct: projMargin,
    profitDeltaCad: round2(projProfitR - baseProfitR),
    revenueDeltaCad: round2(projRevR - baseRevR),
    affectedProductsCount,
    skippedPendingCostCount,
  };
}

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes Excel/Sheets formula injection
 * (`=`, `+`, `-`, `@`, tab, CR) on string values.
 */
function sanitizeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? String(raw) : '';
  }
  if (typeof raw === 'boolean') {
    return raw ? 'true' : 'false';
  }

  let text = String(raw);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Generates an Excel-ready UTF-8 CSV with BOM (`\uFEFF`) and formula-injection defense.
 */
export function buildCsvExport(
  rows: Array<Record<string, unknown>>,
  columns?: Array<{ key: string; label: string }>
): string {
  const bom = '\uFEFF';
  if (rows.length === 0 && (!columns || columns.length === 0)) {
    return bom;
  }

  const resolvedCols =
    columns && columns.length > 0
      ? columns
      : Object.keys(rows[0]).map((key) => ({ key, label: key }));

  const headerLine = resolvedCols.map((c) => sanitizeCsvCell(c.label)).join(',');
  const dataLines = rows.map((row) =>
    resolvedCols.map((c) => sanitizeCsvCell(row[c.key])).join(',')
  );

  return bom + [headerLine, ...dataLines].join('\r\n');
}

/**
 * Validates PATCH /api/finance/costs/[id] body (`{ unit_cost: number | null }`).
 */
export function validateUnitCostPatch(body: unknown): ValidationResult<{ unit_cost: number | null }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object' };
  }
  const record = body as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, 'unit_cost')) {
    return { valid: false, error: 'unit_cost field is required (number >= 0 or null)' };
  }

  const raw = record.unit_cost;
  if (raw === null) {
    return { valid: true, data: { unit_cost: null } };
  }

  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { valid: false, error: 'unit_cost must be a finite number >= 0 or null' };
  }
  if (raw < 0) {
    return { valid: false, error: 'unit_cost cannot be negative' };
  }

  return { valid: true, data: { unit_cost: round2(raw) } };
}

/**
 * Validates POST /api/finance/expenses payload.
 */
export function validateExpenseInput(body: unknown): ValidationResult<ExpenseInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Request body must be a JSON object' };
  }

  const record = body as Record<string, unknown>;
  const category = typeof record.category === 'string' ? record.category.trim() : '';
  if (!EXPENSE_CATEGORY_SET.has(category)) {
    return {
      valid: false,
      error: `Invalid expense category "${category}". Allowed: ${EXPENSE_CATEGORIES.join(', ')}`,
    };
  }

  const description = typeof record.description === 'string' ? record.description.trim() : '';
  if (!description) {
    return { valid: false, error: 'description is required' };
  }
  if (description.length > 240) {
    return { valid: false, error: 'description cannot exceed 240 characters' };
  }

  if (typeof record.amount !== 'number' || !Number.isFinite(record.amount) || record.amount <= 0) {
    return { valid: false, error: 'amount must be a finite number greater than 0' };
  }

  const expenseDateRaw =
    typeof record.expense_date === 'string' ? record.expense_date.trim() : '';
  try {
    parseDateString(expenseDateRaw);
  } catch (err: any) {
    return { valid: false, error: err?.message || 'Invalid expense_date (expected YYYY-MM-DD)' };
  }

  return {
    valid: true,
    data: {
      category: category as ExpenseCategory,
      description,
      amount: round2(record.amount),
      expense_date: expenseDateRaw,
    },
  };
}

/**
 * Computes the immediately preceding calendar period of equal day count.
 * Example: 2026-12-21..2026-12-27 (7 days) -> 2026-12-14..2026-12-20 (7 days).
 */
export function computePreviousPeriodRange(
  fromStr: string,
  toStr: string,
  tz: string = DEFAULT_TIMEZONE
): UtcPeriodRange {
  const current = getPeriodUtcRange(fromStr, toStr, tz);
  const fromParts = parseDateString(current.from);
  const prevEndDate = new Date(Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day - 1));
  const prevStartDate = new Date(
    Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day - current.dayCount)
  );

  const fmt = (d: Date) =>
    `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(
      2,
      '0'
    )}-${String(d.getUTCDate()).padStart(2, '0')}`;

  return getPeriodUtcRange(fmt(prevStartDate), fmt(prevEndDate), tz);
}

/**
 * Computes percentage change vs previous period (returns null if previous === 0).
 */
export function computePercentDelta(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) {
    return null;
  }
  return round1(((current - previous) / Math.abs(previous)) * 100);
}

export interface OrderCostedLineSample {
  subtotal: number;
  quantity: number;
  unit_cost_snapshot: number | null;
}

/**
 * Pure reference calculator matching the prorated combo-discount SQL CTE in `getFinanceReport`.
 * Ensures that for 100%-costed orders:
 *   `revenueWithCost === netRevenue` and `grossProfit === netRevenue - cogs`.
 * For partially-costed orders, `comboDiscount` is prorated by each costed line's share of gross subtotal.
 */
export function computeOrderCostedNetRevenue(
  lines: OrderCostedLineSample[],
  comboDiscount: number
): {
  revenueWithCost: number;
  cogs: number | null;
  grossProfit: number | null;
  grossMarginPct: number | null;
} {
  const safeDiscount = Math.max(0, Number.isFinite(comboDiscount) ? comboDiscount : 0);
  const orderGrossSubtotal = lines.reduce((sum, l) => sum + Math.max(0, Number(l.subtotal) || 0), 0);

  let revWithCost = 0;
  let cogsSum = 0;
  let hasCosted = false;

  for (const line of lines) {
    if (line.unit_cost_snapshot === null || line.unit_cost_snapshot === undefined) {
      continue;
    }
    const sub = Math.max(0, Number(line.subtotal) || 0);
    const qty = Math.max(0, Number(line.quantity) || 0);
    const cost = Math.max(0, Number(line.unit_cost_snapshot) || 0);
    const lineDiscount =
      orderGrossSubtotal > 0 ? safeDiscount * (sub / orderGrossSubtotal) : 0;

    hasCosted = true;
    revWithCost += sub - lineDiscount;
    cogsSum += cost * qty;
  }

  if (!hasCosted) {
    return {
      revenueWithCost: 0,
      cogs: null,
      grossProfit: null,
      grossMarginPct: null,
    };
  }

  const revenueWithCost = round2(Math.max(0, revWithCost));
  const cogs = round2(cogsSum);
  const grossProfit = round2(revenueWithCost - cogs);
  const grossMarginPct =
    revenueWithCost > 0 ? round1((grossProfit / revenueWithCost) * 100) : null;

  return { revenueWithCost, cogs, grossProfit, grossMarginPct };
}
