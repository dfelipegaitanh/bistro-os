import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeOrderCostedNetRevenue } from '../lib/finance/analytics.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('finance API routes exist and wire validators, separated queries, and timezone ranges', () => {
  const reportRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'finance', 'report', 'route.ts'),
    'utf8'
  );
  const costRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'finance', 'costs', '[id]', 'route.ts'),
    'utf8'
  );
  const expensesRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'finance', 'expenses', 'route.ts'),
    'utf8'
  );
  const expenseDeleteRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'finance', 'expenses', '[id]', 'route.ts'),
    'utf8'
  );
  const queriesSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'queries.ts'), 'utf8');

  // Report route uses getPeriodUtcRange + computePreviousPeriodRange
  assert.match(reportRoute, /getPeriodUtcRange/);
  assert.match(reportRoute, /computePreviousPeriodRange/);
  assert.match(reportRoute, /getFinanceReport/);
  assert.match(reportRoute, /includeActive/);

  // Cost PATCH route validates via validateUnitCostPatch and calls updateProductUnitCost (never touches order_items)
  assert.match(costRoute, /validateUnitCostPatch/);
  assert.match(costRoute, /updateProductUnitCost/);
  assert.doesNotMatch(costRoute, /order_items/);

  // Expenses CRUD routes
  assert.match(expensesRoute, /listExpenses/);
  assert.match(expensesRoute, /createExpense/);
  assert.match(expensesRoute, /validateExpenseInput/);
  assert.match(expensesRoute, /status:\s*201/);
  assert.match(expenseDeleteRoute, /deleteExpense/);

  // Query contracts: separated orders vs order_items, CANCELLED excluded, hourly in target tz, NULL preserved
  const financeFn = queriesSrc.slice(queriesSrc.indexOf('export async function getFinanceReport'));
  assert.ok(financeFn.length > 0, 'getFinanceReport must exist');
  assert.match(financeFn, /AT TIME ZONE \$4/i);
  assert.match(financeFn, /unit_cost_snapshot IS NOT NULL/i);
  assert.match(financeFn, /unit_cost_snapshot IS NULL/i);
  assert.match(financeFn, /computeMenuMatrix/);
  assert.match(financeFn, /status = ANY\(\$3::text\[\]\)/i);
  assert.doesNotMatch(financeFn, /CURRENT_DATE/i, 'Finance queries must never use UTC CURRENT_DATE');

  // updateProductUnitCost MUST only update products table, never order_items snapshots
  const updateCostFnMatch = queriesSrc.match(/export async function updateProductUnitCost[\s\S]*?return \{[\s\S]*?\};/);
  assert.ok(updateCostFnMatch);
  assert.match(updateCostFnMatch[0], /UPDATE products/i);
  assert.doesNotMatch(updateCostFnMatch[0], /order_items/i);

  // Prorated combo_discount subtraction MUST be wired in BOTH current and previous period CTEs
  const orderTotalsMatches = financeFn.match(/WITH order_totals AS/gi) || [];
  assert.ok(
    orderTotalsMatches.length >= 2,
    'Expected prorated order_totals CTE in both current and previous period COGS queries'
  );
  assert.match(financeFn, /ot\.combo_discount \* \(oi\.subtotal \/ ot\.order_gross_subtotal\)/i);
});

test('computeOrderCostedNetRevenue subtracts combo_discount so grossProfit === netRevenue - cogs (never inflated)', () => {
  // Exact scenario reported by @verifier-final:
  // Combo order: gross = $24.00, combo_discount = $1.50, netRevenue = $22.50, cogs = $7.50
  const comboFull = computeOrderCostedNetRevenue(
    [
      { subtotal: 15.0, quantity: 1, unit_cost_snapshot: 5.0 },
      { subtotal: 5.5, quantity: 1, unit_cost_snapshot: 1.5 },
      { subtotal: 3.5, quantity: 1, unit_cost_snapshot: 1.0 },
    ],
    1.5
  );

  assert.equal(comboFull.revenueWithCost, 22.5);
  assert.equal(comboFull.cogs, 7.5);
  // MUST be 15.00 (22.50 - 7.50), NOT 16.50 (24.00 - 7.50)!
  assert.equal(comboFull.grossProfit, 15.0);
  assert.equal(comboFull.grossMarginPct, 66.7);

  // Partial cost coverage: 1 costed line ($12 of $24 = 50% of gross -> bears 50% of $1.50 = $0.75 discount)
  const comboPartial = computeOrderCostedNetRevenue(
    [
      { subtotal: 12.0, quantity: 1, unit_cost_snapshot: 4.0 },
      { subtotal: 12.0, quantity: 1, unit_cost_snapshot: null },
    ],
    1.5
  );
  assert.equal(comboPartial.revenueWithCost, 11.25);
  assert.equal(comboPartial.cogs, 4.0);
  assert.equal(comboPartial.grossProfit, 7.25);

  // Zero cost coverage: MUST return cogs = null, grossProfit = null (never 100% margin)
  const comboPending = computeOrderCostedNetRevenue(
    [{ subtotal: 24.0, quantity: 1, unit_cost_snapshot: null }],
    1.5
  );
  assert.deepEqual(comboPending, {
    revenueWithCost: 0,
    cogs: null,
    grossProfit: null,
    grossMarginPct: null,
  });
});
