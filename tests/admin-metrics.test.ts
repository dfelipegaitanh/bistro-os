import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeAdminDailyMetricsFromSamples,
  normalizeAdminDailyMetrics,
  validateAdminProductPatch,
} from '../lib/admin/metrics.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('validateAdminProductPatch accepts valid is_available, base_price, or both and rounds price to 2 decimals', () => {
  const onlyAvail = validateAdminProductPatch({ is_available: false });
  assert.equal(onlyAvail.valid, true);
  assert.deepEqual(onlyAvail.patch, { is_available: false });

  const onlyPrice = validateAdminProductPatch({ base_price: 18.756 });
  assert.equal(onlyPrice.valid, true);
  assert.deepEqual(onlyPrice.patch, { base_price: 18.76 });

  const freeItem = validateAdminProductPatch({ base_price: 0 });
  assert.equal(freeItem.valid, true);
  assert.deepEqual(freeItem.patch, { base_price: 0 });

  const both = validateAdminProductPatch({ is_available: true, base_price: 21.5 });
  assert.equal(both.valid, true);
  assert.deepEqual(both.patch, { is_available: true, base_price: 21.5 });
});

test('validateAdminProductPatch strictly rejects invalid types, negatives, NaN/Infinity, and empty payloads', () => {
  const invalidPayloads: unknown[] = [
    null,
    undefined,
    'invalid',
    [],
    {},
    { is_available: undefined, base_price: undefined },
    { is_available: 'false' },
    { is_available: 1 },
    { is_available: null },
    { base_price: -0.01 },
    { base_price: Number.NaN },
    { base_price: Number.POSITIVE_INFINITY },
    { base_price: Number.NEGATIVE_INFINITY },
    { base_price: '16.50' },
    { base_price: null },
    { is_available: true, base_price: -5 },
  ];

  for (const payload of invalidPayloads) {
    const res = validateAdminProductPatch(payload);
    assert.equal(
      res.valid,
      false,
      `Expected payload ${JSON.stringify(payload)} to fail validation`
    );
    assert.ok(res.error && res.error.length > 0);
  }
});

test('normalizeAdminDailyMetrics converts SQL numeric strings, discriminates served vs active, and sorts top 5', () => {
  const metrics = normalizeAdminDailyMetrics(
    {
      served_sales_cad: '124.50',
      active_sales_cad: '42.00',
      combo_discounts_cad: '4.50',
      active_count: '2',
      served_count: '4',
      cancelled_count: '1',
      avg_prep_minutes: '9.46',
    },
    [
      { product_id: 'p1', product_name: 'A', category_id: 'burgers', units_sold: '3', revenue_cad: '49.50' },
      { product_id: 'p2', product_name: 'B', category_id: 'drinks', units_sold: '10', revenue_cad: '55.00' },
      { product_id: 'p3', product_name: 'C', category_id: 'sides', units_sold: '7', revenue_cad: '38.50' },
      { product_id: 'p4', product_name: 'D', category_id: 'pizzas', units_sold: '7', revenue_cad: '140.00' },
      { product_id: 'p5', product_name: 'E', category_id: 'dogs', units_sold: '5', revenue_cad: '62.50' },
      { product_id: 'p6', product_name: 'F', category_id: 'desserts', units_sold: '1', revenue_cad: '6.50' },
    ]
  );

  assert.equal(metrics.sales.served_cad, 124.5);
  assert.equal(metrics.sales.active_cad, 42);
  assert.equal(metrics.sales.total_cad, 166.5);
  assert.equal(metrics.sales.combo_discounts_cad, 4.5);

  assert.equal(metrics.orders.active, 2);
  assert.equal(metrics.orders.served, 4);
  assert.equal(metrics.orders.cancelled, 1);
  assert.equal(metrics.orders.non_cancelled, 6);
  assert.equal(metrics.orders.total, 7);

  // 166.50 / 6 non-cancelled orders = 27.75
  assert.equal(metrics.avg_ticket_cad, 27.75);
  assert.equal(metrics.avg_prep_minutes, 9.5);

  // Top 5 ordered by units_sold DESC, then revenue_cad DESC (p4 before p3 on tie)
  assert.equal(metrics.top_products.length, 5);
  assert.deepEqual(
    metrics.top_products.map((p) => p.product_id),
    ['p2', 'p4', 'p3', 'p5', 'p1']
  );
});

test('normalizeAdminDailyMetrics handles empty day cleanly without NaN or division by zero', () => {
  const empty = normalizeAdminDailyMetrics(null, []);
  assert.deepEqual(empty, {
    sales: { served_cad: 0, active_cad: 0, total_cad: 0, combo_discounts_cad: 0 },
    orders: { total: 0, non_cancelled: 0, active: 0, served: 0, cancelled: 0 },
    avg_ticket_cad: 0,
    avg_prep_minutes: null,
    top_products: [],
  });
});

test('computeAdminDailyMetricsFromSamples prevents combo/order double-counting, excludes CANCELLED, and uses served_at with updated_at fallback', () => {
  const orders = [
    // SERVED combo order with 3 order_items -> total_amount & combo_discount counted ONCE, uses served_at (10 min) even though updated_at is 45 min later (e.g. reopened)
    {
      id: 'ord-1',
      status: 'SERVED' as const,
      total_amount: 24.0,
      combo_discount: 1.5,
      created_at: '2026-12-27T18:00:00.000Z',
      served_at: '2026-12-27T18:10:00.000Z',
      updated_at: '2026-12-27T18:45:00.000Z',
    },
    // Legacy SERVED order without served_at -> falls back to updated_at (6 min)
    {
      id: 'ord-2',
      status: 'SERVED' as const,
      total_amount: 19.5,
      combo_discount: 0,
      created_at: '2026-12-27T19:00:00.000Z',
      served_at: null,
      updated_at: '2026-12-27T19:06:00.000Z',
    },
    // Active IN_PREP order -> counted in active_cad, NOT in avg_prep_minutes
    {
      id: 'ord-3',
      status: 'IN_PREP' as const,
      total_amount: 16.5,
      combo_discount: 1.5,
      created_at: '2026-12-27T20:00:00.000Z',
      served_at: null,
      updated_at: '2026-12-27T20:05:00.000Z',
    },
    // CANCELLED order -> excluded from sales, combo_discounts, avg_ticket, and top_products
    {
      id: 'ord-4',
      status: 'CANCELLED' as const,
      total_amount: 99.0,
      combo_discount: 3.0,
      created_at: '2026-12-27T20:10:00.000Z',
      served_at: null,
      updated_at: '2026-12-27T20:12:00.000Z',
    },
  ];

  const items = [
    // 3 lines for ord-1 (must NOT triple ord-1 total_amount or combo_discount)
    { order_id: 'ord-1', product_id: 'bogotana-clasica', product_name: 'La Bogotana', category_id: 'burgers', quantity: 1, subtotal: 16.5 },
    { order_id: 'ord-1', product_id: 'papas-rusticas', product_name: 'Papas Rústicas', category_id: 'sides', quantity: 1, subtotal: 5.5 },
    { order_id: 'ord-1', product_id: 'gaseosa-postobon', product_name: 'Gaseosa', category_id: 'drinks', quantity: 1, subtotal: 3.5 },
    // 1 line for ord-2
    { order_id: 'ord-2', product_id: 'pizza-pepperoni-doble', product_name: 'Doble Pepperoni', category_id: 'pizzas', quantity: 1, subtotal: 19.5 },
    // 1 line for ord-3
    { order_id: 'ord-3', product_id: 'bogotana-clasica', product_name: 'La Bogotana', category_id: 'burgers', quantity: 2, subtotal: 33.0 },
    // Huge cancelled order item that MUST NOT enter top_products
    { order_id: 'ord-4', product_id: 'churros-criollos', product_name: 'Churros', category_id: 'desserts', quantity: 20, subtotal: 120.0 },
  ];

  const result = computeAdminDailyMetricsFromSamples(orders, items);

  assert.equal(result.sales.served_cad, 43.5);
  assert.equal(result.sales.active_cad, 16.5);
  assert.equal(result.sales.total_cad, 60);
  // Combo discounts: 1.5 (ord-1) + 1.5 (ord-3) = 3.0 (NOT multiplied by 3 items, NOT counting ord-4)
  assert.equal(result.sales.combo_discounts_cad, 3);

  assert.equal(result.orders.served, 2);
  assert.equal(result.orders.active, 1);
  assert.equal(result.orders.cancelled, 1);
  assert.equal(result.orders.non_cancelled, 3);
  assert.equal(result.orders.total, 4);

  // Avg ticket: 60 / 3 = 20.00
  assert.equal(result.avg_ticket_cad, 20);
  // Avg prep: (10 min + 6 min) / 2 = 8.0 min
  assert.equal(result.avg_prep_minutes, 8);

  // Top products: bogotana-clasica = 3 units; churros-criollos (CANCELLED) MUST be absent
  assert.equal(result.top_products[0].product_id, 'bogotana-clasica');
  assert.equal(result.top_products[0].units_sold, 3);
  assert.equal(
    result.top_products.some((p) => p.product_id === 'churros-criollos'),
    false
  );
});

test('admin API routes and SQL queries follow separated-query, timezone, and CATALOG_UPDATED SSE contracts', () => {
  const productsRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'admin', 'products', 'route.ts'),
    'utf8'
  );
  const productPatchRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'admin', 'products', '[id]', 'route.ts'),
    'utf8'
  );
  const metricsRoute = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'admin', 'metrics', 'route.ts'),
    'utf8'
  );
  const queriesSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'lib', 'db', 'queries.ts'),
    'utf8'
  );

  // Routes wire expected handlers & SSE
  assert.match(productsRoute, /getAllProductsForAdmin/);
  assert.match(productPatchRoute, /validateAdminProductPatch/);
  assert.match(productPatchRoute, /updateProductAdmin/);
  assert.match(productPatchRoute, /type:\s*'CATALOG_UPDATED'/);
  assert.match(metricsRoute, /getDayUtcRange/);
  assert.match(metricsRoute, /getAdminDailyMetrics/);

  // Queries separate orders aggregation from order_items aggregation and use COALESCE(served_at, updated_at)
  assert.match(queriesSrc, /async function getAdminDailyMetrics/);
  assert.match(queriesSrc, /COALESCE\(served_at,\s*updated_at\)\s*-\s*created_at/i);
  assert.match(queriesSrc, /o\.status\s*<>\s*'CANCELLED'/i);
  assert.doesNotMatch(queriesSrc, /CURRENT_DATE/i, 'Admin metrics must never rely on UTC CURRENT_DATE');
});
