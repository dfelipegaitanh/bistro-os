import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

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
});
