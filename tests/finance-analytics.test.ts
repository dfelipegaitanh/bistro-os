import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPENSE_CATEGORIES,
  buildCsvExport,
  computeMenuMatrix,
  computePercentDelta,
  computePreviousPeriodRange,
  simulateWhatIf,
  validateExpenseInput,
  validateUnitCostPatch,
  type ProductProfitItem,
} from '../lib/finance/analytics.ts';

function makeProductItem(
  overrides: Partial<ProductProfitItem> & Pick<ProductProfitItem, 'product_id' | 'product_name'>
): ProductProfitItem {
  const units = overrides.units_with_cost ?? overrides.units_total ?? 10;
  const rev = overrides.revenue_with_cost_cad ?? overrides.revenue_cad ?? units * 20;
  const cogs = overrides.cogs_cad === undefined ? units * 10 : overrides.cogs_cad;
  const profit = cogs !== null ? rev - cogs : null;
  const marginPct = profit !== null && rev > 0 ? (profit / rev) * 100 : null;
  const unitMargin = profit !== null && units > 0 ? profit / units : null;

  return {
    category_id: 'burgers',
    category_name: 'Hamburguesas Criollas',
    units_total: units,
    units_solo: units,
    units_combo: 0,
    revenue_cad: rev,
    revenue_with_cost_cad: cogs !== null ? rev : 0,
    cogs_cad: cogs,
    units_with_cost: cogs !== null ? units : 0,
    units_pending_cost: cogs !== null ? 0 : units,
    gross_profit_cad: profit,
    gross_margin_pct: marginPct,
    unit_margin_cad: unitMargin,
    avg_unit_price_cad: units > 0 ? rev / units : 0,
    avg_unit_cost_cad: cogs !== null && units > 0 ? cogs / units : null,
    current_base_price: 20,
    current_unit_cost: cogs !== null && units > 0 ? cogs / units : null,
    avg_rating: null,
    rating_count: 0,
    ...overrides,
  };
}

test('computeMenuMatrix classifies BCG quadrants via medians and keeps NULL cost strictly pending_cost', () => {
  const items: ProductProfitItem[] = [
    // High vol (20), High margin ($12/u) -> star (4.8★)
    makeProductItem({
      product_id: 'star-1',
      product_name: 'Bogotana',
      units_total: 20,
      units_with_cost: 20,
      revenue_cad: 400,
      revenue_with_cost_cad: 400,
      cogs_cad: 160,
      avg_rating: 4.8,
      rating_count: 6,
    }),
    // High vol (16), Low margin ($5/u) -> workhorse (4.7★ -> hint suggests price bump)
    makeProductItem({
      product_id: 'wh-1',
      product_name: 'Callejero',
      units_total: 16,
      units_with_cost: 16,
      revenue_cad: 240,
      revenue_with_cost_cad: 240,
      cogs_cad: 160,
      avg_rating: 4.7,
      rating_count: 5,
    }),
    // Low vol (6), High margin ($11/u) -> puzzle (4.5★ -> push in combo)
    makeProductItem({
      product_id: 'pz-1',
      product_name: 'Encocada',
      units_total: 6,
      units_with_cost: 6,
      revenue_cad: 132,
      revenue_with_cost_cad: 132,
      cogs_cad: 66,
      avg_rating: 4.5,
      rating_count: 4,
    }),
    // Low vol (4), Low margin ($4/u) -> dog (2.9★ -> redesign or remove)
    makeProductItem({
      product_id: 'dog-1',
      product_name: 'Lastre',
      units_total: 4,
      units_with_cost: 4,
      revenue_cad: 48,
      revenue_with_cost_cad: 48,
      cogs_cad: 32,
      avg_rating: 2.9,
      rating_count: 4,
    }),
    // Missing cost (NULL) -> MUST be pending_cost (NEVER star / 100% margin!)
    makeProductItem({
      product_id: 'pend-1',
      product_name: 'Sin Costo',
      units_total: 30,
      units_with_cost: 0,
      revenue_cad: 600,
      revenue_with_cost_cad: 0,
      cogs_cad: null,
      gross_profit_cad: null,
      gross_margin_pct: null,
      unit_margin_cad: null,
    }),
  ];

  const matrix = computeMenuMatrix(items);
  // Medians computed over 4 costed items: volumes [4, 6, 16, 20] -> 11; margins [4, 5, 11, 12] -> 8
  assert.equal(matrix.medianVolume, 11);
  assert.equal(matrix.medianUnitMarginCad, 8);
  assert.deepEqual(matrix.counts, {
    star: 1,
    workhorse: 1,
    puzzle: 1,
    dog: 1,
    pending_cost: 1,
  });

  const byId = new Map(matrix.items.map((i) => [i.product_id, i]));
  assert.equal(byId.get('star-1')?.bcg, 'star');
  assert.equal(byId.get('wh-1')?.bcg, 'workhorse');
  assert.match(byId.get('wh-1')?.hint || '', /\+\$0\.50/);
  assert.equal(byId.get('pz-1')?.bcg, 'puzzle');
  assert.match(byId.get('pz-1')?.hint || '', /Combo Criollo/);
  assert.equal(byId.get('dog-1')?.bcg, 'dog');
  assert.match(byId.get('dog-1')?.hint || '', /retirar/i);
  assert.equal(byId.get('pend-1')?.bcg, 'pending_cost');
  assert.match(byId.get('pend-1')?.hint || '', /no se asume 100%/i);
});

test('simulateWhatIf projects price, cost, and volume changes without mutating inputs or counting pending_cost', () => {
  const simMatrix = computeMenuMatrix([
    makeProductItem({
      product_id: 'wh',
      product_name: 'Caballito',
      units_total: 10,
      units_with_cost: 10,
      revenue_cad: 100,
      revenue_with_cost_cad: 100,
      cogs_cad: 70, // margin $3/u
    }),
    makeProductItem({
      product_id: 'st',
      product_name: 'Estrella',
      units_total: 20,
      units_with_cost: 20,
      revenue_cad: 400,
      revenue_with_cost_cad: 400,
      cogs_cad: 160, // margin $12/u
    }),
    makeProductItem({
      product_id: 'pend',
      product_name: 'Sin Costo',
      units_total: 5,
      units_with_cost: 0,
      revenue_cad: 100,
      revenue_with_cost_cad: 0,
      cogs_cad: null,
    }),
  ]);

  // Baseline: rev 500, cogs 230, profit 270; medians: vol 15, margin $7.5 -> 'wh' is dog, 'st' is star
  const simBefore = JSON.stringify(simMatrix.items);
  const sim = simulateWhatIf(simMatrix.items, {
    priceDelta: 1,
    costDeltaPct: -10,
    volumeDeltaPct: 0,
    targetBcg: ['dog'],
  });

  assert.equal(sim.baselineRevenueCad, 500);
  assert.equal(sim.baselineCogsCad, 230);
  assert.equal(sim.baselineGrossProfitCad, 270);
  // Targeted 'wh': rev 100 -> 110 (+10), cogs 70 -> 63 (-7), profit +17 -> 287
  assert.equal(sim.projectedRevenueCad, 510);
  assert.equal(sim.projectedCogsCad, 223);
  assert.equal(sim.projectedGrossProfitCad, 287);
  assert.equal(sim.profitDeltaCad, 17);
  assert.equal(sim.affectedProductsCount, 1);
  assert.equal(sim.skippedPendingCostCount, 1);
  assert.equal(JSON.stringify(simMatrix.items), simBefore, 'simulateWhatIf must be strictly pure');
});

test('buildCsvExport adds UTF-8 BOM, escapes RFC 4180 characters, and neutralizes formula injection', () => {
  const csv = buildCsvExport(
    [
      {
        name: '=SUM(A1:A2)',
        note: 'Con, coma y "comillas"\ny salto',
        alt: '+cmd',
        minus: '-1+1',
        at: '@evil',
        price: 16.5,
      },
    ],
    [
      { key: 'name', label: 'Plato' },
      { key: 'note', label: 'Nota' },
      { key: 'alt', label: 'Alt' },
      { key: 'minus', label: 'Minus' },
      { key: 'at', label: 'At' },
      { key: 'price', label: 'Precio' },
    ]
  );

  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.match(csv, /'=SUM\(A1:A2\)/);
  assert.match(csv, /"Con, coma y ""comillas""\ny salto"/);
  assert.match(csv, /'\+cmd/);
  assert.match(csv, /'-1\+1/);
  assert.match(csv, /'@evil/);
  assert.match(csv, /,16\.5$/);
});

test('validateUnitCostPatch, validateExpenseInput, computePreviousPeriodRange, and computePercentDelta', () => {
  assert.deepEqual(validateUnitCostPatch({ unit_cost: null }), {
    valid: true,
    data: { unit_cost: null },
  });
  assert.deepEqual(validateUnitCostPatch({ unit_cost: 0 }), {
    valid: true,
    data: { unit_cost: 0 },
  });
  assert.deepEqual(validateUnitCostPatch({ unit_cost: 7.346 }), {
    valid: true,
    data: { unit_cost: 7.35 },
  });
  assert.equal(validateUnitCostPatch({ unit_cost: -1 }).valid, false);
  assert.equal(validateUnitCostPatch({ unit_cost: '7.5' }).valid, false);
  assert.equal(validateUnitCostPatch({}).valid, false);

  assert.equal(EXPENSE_CATEGORIES.length, 7);
  assert.deepEqual(
    validateExpenseInput({
      category: 'merma',
      description: '  Carne vencida  ',
      amount: 45.678,
      expense_date: '2026-12-27',
    }),
    {
      valid: true,
      data: {
        category: 'merma',
        description: 'Carne vencida',
        amount: 45.68,
        expense_date: '2026-12-27',
      },
    }
  );
  assert.equal(
    validateExpenseInput({
      category: 'inventada',
      description: 'X',
      amount: 10,
      expense_date: '2026-12-27',
    }).valid,
    false
  );
  assert.equal(
    validateExpenseInput({
      category: 'arriendo',
      description: 'Local',
      amount: 0,
      expense_date: '2026-12-27',
    }).valid,
    false
  );
  assert.equal(
    validateExpenseInput({
      category: 'arriendo',
      description: 'Local',
      amount: 500,
      expense_date: '2026-02-30',
    }).valid,
    false
  );

  // Previous period range matches equal day count in America/Bogota
  const prev = computePreviousPeriodRange('2026-12-21', '2026-12-27', 'America/Bogota');
  assert.equal(prev.from, '2026-12-14');
  assert.equal(prev.to, '2026-12-20');
  assert.equal(prev.dayCount, 7);
  assert.equal(prev.startUtc, '2026-12-14T05:00:00.000Z');
  assert.equal(prev.endUtc, '2026-12-21T05:00:00.000Z');

  assert.equal(computePercentDelta(120, 100), 20);
  assert.equal(computePercentDelta(75, 100), -25);
  assert.equal(computePercentDelta(50, 0), null);
});
