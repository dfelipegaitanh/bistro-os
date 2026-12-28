// ============================================================================
// tests/integration/orders.integration.mjs — Ephemeral HTTP Integration Suite
// ============================================================================
// Safety lock: refuses to run directly against remote URLs or without the
// ephemeral runner flag / explicit ALLOW_LIVE_DB_TEST=1 opt-in.
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import process from 'node:process';

const BASE_URL = (process.env.INTEGRATION_BASE_URL || 'http://127.0.0.1:3005').replace(/\/+$/, '');
const IS_EPHEMERAL_RUNNER = process.env.INTEGRATION_EPHEMERAL_RUNNER === '1';
const ALLOW_LIVE = process.env.ALLOW_LIVE_DB_TEST === '1';

function isLocalhostUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1';
  } catch {
    return false;
  }
}

if (!IS_EPHEMERAL_RUNNER && (!isLocalhostUrl(BASE_URL) || !ALLOW_LIVE)) {
  console.error(
    `[SAFETY ABORT] Refusing to run mutating integration tests against "${BASE_URL}".\n` +
      'Run via `npm run test:integration` (uses isolated PGLITE_DATA_DIR=memory://), ' +
      'or explicitly set ALLOW_LIVE_DB_TEST=1 for a local sandbox URL.'
  );
  process.exit(1);
}

function getTodayInBogota() {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(new Date())
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

async function apiJson(path, init = {}) {
  const headers = {
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    ...(init.headers || {}),
  };
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, data };
}

test('1. idempotency 5x with same idempotency_key creates 1 order (201) and replays 4x (200)', async () => {
  const idempotencyKey = crypto.randomUUID();
  const payload = {
    idempotency_key: idempotencyKey,
    customer_name: 'Prueba Idempotencia',
    items: [{ product_id: 'bogotana-clasica', quantity: 1 }],
  };

  // First call creates order (201)
  const first = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  assert.equal(first.status, 201);
  assert.equal(first.data?.success, true);
  assert.equal(first.data?.replayed, false);
  assert.ok(first.data?.order?.id);
  const createdOrderId = first.data.order.id;

  // Next 4 calls replay same order (200 + X-Idempotent-Replay: true)
  for (let i = 0; i < 4; i += 1) {
    const replay = await apiJson('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    assert.equal(replay.status, 200, `Replay #${i + 1} should return 200`);
    assert.equal(replay.headers.get('x-idempotent-replay'), 'true');
    assert.equal(replay.data?.success, true);
    assert.equal(replay.data?.replayed, true);
    assert.equal(replay.data?.order?.id, createdOrderId);
  }
});

test('2. authoritative server-side pricing charges limonada-panela and soda-lulo at $5.50 CAD each', async () => {
  const res = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Prueba Precios',
      items: [
        { product_id: 'limonada-panela', quantity: 1, unit_price: 0.01 },
        { product_id: 'soda-lulo', quantity: 1, unit_price: 0.01 },
      ],
    }),
  });

  assert.equal(res.status, 201);
  const order = res.data.order;
  const limonada = order.items.find((i) => i.product_id === 'limonada-panela');
  const soda = order.items.find((i) => i.product_id === 'soda-lulo');

  assert.equal(limonada?.unit_price, 5.5);
  assert.equal(soda?.unit_price, 5.5);
  assert.equal(order.combo_discount, 0);
  assert.equal(order.total_amount, 11.0);
});

test('3. rejects 400 on duplicate combo_children categories and cross-category extras', async () => {
  // Duplicate combo_children (2 sides + 1 drink)
  const dupCombo = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Combo Invalido',
      items: [
        {
          product_id: 'bogotana-clasica',
          quantity: 1,
          combo_children: [
            { product_id: 'papas-rusticas' },
            { product_id: 'yucas-crocantes' },
            { product_id: 'gaseosa-postobon' },
          ],
        },
      ],
    }),
  });
  assert.equal(dupCombo.status, 400);
  assert.equal(dupCombo.data?.success, false);

  // Pizza extra on a burger
  const pizzaExtraOnBurger = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Extra Cruzado 1',
      items: [
        {
          product_id: 'bogotana-clasica',
          quantity: 1,
          modifiers: { extras: ['borde-queso'] },
        },
      ],
    }),
  });
  assert.equal(pizzaExtraOnBurger.status, 400);
  assert.equal(pizzaExtraOnBurger.data?.success, false);

  // Criollo extra on a pizza
  const criolloExtraOnPizza = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Extra Cruzado 2',
      items: [
        {
          product_id: 'pizza-pepperoni-doble',
          quantity: 1,
          modifiers: { extras: ['huevo-criollo'] },
        },
      ],
    }),
  });
  assert.equal(criolloExtraOnPizza.status, 400);
  assert.equal(criolloExtraOnPizza.data?.success, false);
});

test('4 & 5. Combo Criollo links combo_parent_id, applies $1.50 discount, and persists notes truncated to 240 chars', async () => {
  const longNote = 'S'.repeat(300);
  const res = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Combo Notas',
      items: [
        {
          product_id: 'bogotana-clasica',
          quantity: 1,
          modifiers: { without: ['Cebolla'] },
          notes: longNote,
          combo_children: [
            { product_id: 'papas-rusticas' },
            { product_id: 'limonada-panela', notes: '  Poco hielo  ' },
          ],
        },
      ],
    }),
  });

  assert.equal(res.status, 201);
  const order = res.data.order;
  assert.equal(order.combo_discount, 1.5);
  // 16.50 (bogotana) + 5.50 (papas) + 5.50 (limonada) - 1.50 (combo discount) = 26.00
  assert.equal(order.total_amount, 26.0);

  const parent = order.items.find((i) => i.product_id === 'bogotana-clasica');
  const side = order.items.find((i) => i.product_id === 'papas-rusticas');
  const drink = order.items.find((i) => i.product_id === 'limonada-panela');

  assert.ok(parent && side && drink);
  assert.equal(parent.combo_parent_id, null);
  assert.equal(side.combo_parent_id, parent.id);
  assert.equal(drink.combo_parent_id, parent.id);

  // Notes saved and truncated to 240 chars max
  assert.equal(parent.notes?.length, 240);
  assert.equal(parent.notes, 'S'.repeat(240));
  assert.equal(drink.notes, 'Poco hielo');
});

test('6. status transitions enforce PENDING -> IN_PREP -> READY -> SERVED, Undo SERVED -> READY, and terminal CANCELLED', async () => {
  // Order A: full lifecycle + Undo reopen SERVED -> READY
  const orderARes = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Transiciones A',
      items: [{ product_id: 'pizza-pepperoni-doble', quantity: 1 }],
    }),
  });
  assert.equal(orderARes.status, 201);
  const orderAId = orderARes.data.order.id;

  const toInPrep = await apiJson(`/api/orders/${orderAId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'IN_PREP' }),
  });
  assert.equal(toInPrep.status, 200);
  assert.equal(toInPrep.data.order.status, 'IN_PREP');

  const toReady = await apiJson(`/api/orders/${orderAId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'READY' }),
  });
  assert.equal(toReady.status, 200);
  assert.equal(toReady.data.order.status, 'READY');

  const toServed = await apiJson(`/api/orders/${orderAId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'SERVED' }),
  });
  assert.equal(toServed.status, 200);
  assert.equal(toServed.data.order.status, 'SERVED');
  assert.ok(toServed.data.order.served_at, 'served_at must be populated when entering SERVED');
  const firstServedAt = toServed.data.order.served_at;

  // Undo SERVED -> READY allowed
  const reopened = await apiJson(`/api/orders/${orderAId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'READY' }),
  });
  assert.equal(reopened.status, 200);
  assert.equal(reopened.data.order.status, 'READY');

  // Re-serve keeps original served_at (COALESCE)
  const reServed = await apiJson(`/api/orders/${orderAId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'SERVED' }),
  });
  assert.equal(reServed.status, 200);
  assert.equal(reServed.data.order.served_at, firstServedAt);

  // Order B: CANCELLED is strictly terminal
  const orderBRes = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Transiciones B',
      items: [{ product_id: 'churros-criollos', quantity: 1 }],
    }),
  });
  assert.equal(orderBRes.status, 201);
  const orderBId = orderBRes.data.order.id;

  const cancelled = await apiJson(`/api/orders/${orderBId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'CANCELLED' }),
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.order.status, 'CANCELLED');

  const reopenCancelled = await apiJson(`/api/orders/${orderBId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'PENDING' }),
  });
  assert.equal(reopenCancelled.status, 400);
  assert.equal(reopenCancelled.data?.success, false);
});

test('7. admin 86 blocks ordering sold-out product and /api/admin/metrics matches America/Bogota without double-counting', async () => {
  // Mark chicharronera-bbq as 86 / sold out
  const patchOut = await apiJson('/api/admin/products/chicharronera-bbq', {
    method: 'PATCH',
    body: JSON.stringify({ is_available: false }),
  });
  assert.equal(patchOut.status, 200);
  assert.equal(patchOut.data.product.is_available, false);

  // Ordering sold-out product MUST fail with 400
  const rejectedOrder = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Agotado Check',
      items: [{ product_id: 'chicharronera-bbq', quantity: 1 }],
    }),
  });
  assert.equal(rejectedOrder.status, 400);
  assert.equal(rejectedOrder.data?.success, false);

  // Restore availability
  const patchBack = await apiJson('/api/admin/products/chicharronera-bbq', {
    method: 'PATCH',
    body: JSON.stringify({ is_available: true }),
  });
  assert.equal(patchBack.status, 200);
  assert.equal(patchBack.data.product.is_available, true);

  // Metrics check for today in America/Bogota
  // Orders created across tests 1-6:
  // - Test 1: 1x bogotana-clasica ($16.50, active, discount 0)
  // - Test 2: 1x limonada-panela + 1x soda-lulo ($11.00, active, discount 0)
  // - Test 4&5: combo bogotana + papas + limonada ($26.00, active, discount 1.50, 3 order_items!)
  // - Test 6A: 1x pizza-pepperoni-doble ($19.50, SERVED, discount 0)
  // - Test 6B: 1x churros-criollos ($6.00, CANCELLED -> excluded!)
  const todayBogota = getTodayInBogota();
  const metricsRes = await apiJson(
    `/api/admin/metrics?date=${todayBogota}&tz=America/Bogota`
  );
  assert.equal(metricsRes.status, 200);
  assert.equal(metricsRes.data?.success, true);
  assert.equal(metricsRes.data?.tz, 'America/Bogota');
  assert.equal(metricsRes.data?.date, todayBogota);

  const m = metricsRes.data.metrics;
  assert.equal(m.orders.served, 1);
  assert.equal(m.orders.active, 3);
  assert.equal(m.orders.cancelled, 1);
  assert.equal(m.orders.non_cancelled, 4);
  assert.equal(m.orders.total, 5);

  // Revenue exact without combo multiplication across 3 order_items
  assert.equal(m.sales.served_cad, 19.5);
  assert.equal(m.sales.active_cad, 53.5); // 16.50 + 11.00 + 26.00
  assert.equal(m.sales.total_cad, 73.0);
  assert.equal(m.sales.combo_discounts_cad, 1.5); // MUST be 1.5, NOT 4.5!
  assert.equal(m.avg_ticket_cad, 18.25); // 73.00 / 4
  assert.ok(m.avg_prep_minutes !== null && m.avg_prep_minutes >= 0);

  // CANCELLED churros must NOT appear in top_products
  assert.equal(
    m.top_products.some((p) => p.product_id === 'churros-criollos'),
    false
  );
  // bogotana-clasica (2 uds) and limonada-panela (2 uds) must be present
  assert.equal(m.top_products.find((p) => p.product_id === 'bogotana-clasica')?.units_sold, 2);
  assert.equal(m.top_products.find((p) => p.product_id === 'limonada-panela')?.units_sold, 2);
});

test('8. ratings lifecycle: token privacy on /api/orders, 409 before SERVED/duplicate, 400 foreign item, 201 submit, menu avg_rating', async () => {
  // Create Order X (stays PENDING) & Order Y (will be SERVED)
  const orderXRes = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Rating Pending',
      items: [{ product_id: 'bogotana-clasica', quantity: 1 }],
    }),
  });
  assert.equal(orderXRes.status, 201);
  const tokenX = orderXRes.data.order.rating_token;
  const itemXId = orderXRes.data.order.items[0].id;
  assert.ok(tokenX, 'POST /api/orders must return rating_token');

  const orderYRes = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Rating Served',
      items: [{ product_id: 'empanaditas-criollas', quantity: 1 }],
    }),
  });
  assert.equal(orderYRes.status, 201);
  const orderYId = orderYRes.data.order.id;
  const tokenY = orderYRes.data.order.rating_token;
  const itemYId = orderYRes.data.order.items[0].id;
  assert.ok(tokenY);

  // Active GET /api/orders MUST NOT expose rating_token (keeps /board private)
  const activeOrdersRes = await apiJson('/api/orders');
  assert.equal(activeOrdersRes.status, 200);
  for (const ord of activeOrdersRes.data.orders) {
    assert.equal(ord.rating_token, undefined, 'Active GET /api/orders must never expose rating_token');
  }

  // Voting before SERVED -> 409 Conflict
  const beforeServed = await apiJson(`/api/rate/${tokenX}`, {
    method: 'POST',
    body: JSON.stringify({
      orderStars: 5,
      items: [{ orderItemId: itemXId, stars: 5, tags: ['Brutal'] }],
    }),
  });
  assert.equal(beforeServed.status, 409);

  // Advance Order Y properly: PENDING -> IN_PREP -> READY -> SERVED
  for (const nextStatus of ['IN_PREP', 'READY', 'SERVED']) {
    const step = await apiJson(`/api/orders/${orderYId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    assert.equal(step.status, 200);
  }

  // Unknown token -> 404
  const missingToken = await apiJson(`/api/rate/${crypto.randomUUID()}`);
  assert.equal(missingToken.status, 404);

  // Foreign order_item_id -> 400 Bad Request
  const foreignItem = await apiJson(`/api/rate/${tokenY}`, {
    method: 'POST',
    body: JSON.stringify({
      orderStars: 4,
      items: [{ orderItemId: itemXId, stars: 4 }],
    }),
  });
  assert.equal(foreignItem.status, 400);

  // Valid submit after SERVED -> 201 Created
  const submitOk = await apiJson(`/api/rate/${tokenY}`, {
    method: 'POST',
    body: JSON.stringify({
      orderStars: 5,
      orderComment: 'Excelente empaque',
      items: [
        {
          orderItemId: itemYId,
          stars: 5,
          tags: ['Brutal', 'Porción top'],
          comment: 'Súper crocantes',
        },
      ],
    }),
  });
  assert.equal(submitOk.status, 201);
  assert.equal(submitOk.data?.alreadyRated, true);

  // Duplicate submit -> 409 Conflict
  const dupSubmit = await apiJson(`/api/rate/${tokenY}`, {
    method: 'POST',
    body: JSON.stringify({
      orderStars: 1,
      items: [{ orderItemId: itemYId, stars: 1 }],
    }),
  });
  assert.equal(dupSubmit.status, 409);

  // History exposes rating_token + is_rated === true
  const historyRes = await apiJson('/api/orders?scope=history&limit=30');
  assert.equal(historyRes.status, 200);
  const histY = historyRes.data.orders.find((o) => o.id === orderYId);
  assert.ok(histY);
  assert.equal(histY.rating_token, tokenY);
  assert.equal(histY.is_rated, true);

  // GET /api/menu returns aggregated avg_rating & rating_count = 1
  const menuRes = await apiJson('/api/menu');
  assert.equal(menuRes.status, 200);
  const empanaditas = menuRes.data.products.find((p) => p.id === 'empanaditas-criollas');
  assert.ok(empanaditas);
  assert.equal(empanaditas.rating_count, 1);
  assert.equal(empanaditas.avg_rating, 5);

  // GET /api/admin/metrics includes ratings summary
  const todayBogota = getTodayInBogota();
  const metricsRes = await apiJson(`/api/admin/metrics?date=${todayBogota}&tz=America/Bogota`);
  assert.equal(metricsRes.status, 200);
  assert.ok(metricsRes.data.ratings);
  assert.equal(metricsRes.data.ratings.responseCount, 1);
  assert.equal(metricsRes.data.ratings.avgOrderStars, 5);
  assert.equal(metricsRes.data.ratings.recentFeedback.length, 1);
});

test('9. finance accounting: pending_cost on NULL, immutable unit_cost_snapshot, combo discount subtraction, expenses CRUD', async () => {
  const todayBogota = getTodayDateOrToday();
  function getTodayDateOrToday() {
    return getTodayInBogota();
  }

  // A. Before setting any unit_cost, empanaditas-criollas (already SERVED in test 8) MUST be pending_cost (NOT 100% margin!)
  const reportBefore = await apiJson(
    `/api/finance/report?from=${todayBogota}&to=${todayBogota}&tz=America/Bogota`
  );
  assert.equal(reportBefore.status, 200);
  const empRow = reportBefore.data.byProduct.find((p) => p.product_id === 'empanaditas-criollas');
  assert.ok(empRow, 'SERVED empanaditas must appear in report');
  assert.equal(empRow.bcg, 'pending_cost');
  assert.equal(empRow.cogs_cad, null);
  assert.equal(empRow.gross_margin_pct, null);
  assert.equal(reportBefore.data.summary.hasPendingCostLines, true);

  // B. Set unit_cost on 3 products for a 100%-costed Combo Criollo order
  const costRes1 = await apiJson('/api/finance/costs/arepitas-choclo', {
    method: 'PATCH',
    body: JSON.stringify({ unit_cost: 2.0 }),
  });
  assert.equal(costRes1.status, 200);
  assert.equal(costRes1.data.product.unit_cost, 2.0);

  const costRes2 = await apiJson('/api/finance/costs/malta-leche-condensada', {
    method: 'PATCH',
    body: JSON.stringify({ unit_cost: 1.5 }),
  });
  assert.equal(costRes2.status, 200);

  const costRes3 = await apiJson('/api/finance/costs/paisa-montanera', {
    method: 'PATCH',
    body: JSON.stringify({ unit_cost: 8.0 }),
  });
  assert.equal(costRes3.status, 200);

  // Create & SERVE a Combo Criollo order (100% costed):
  // paisa-montanera ($20.50, cost $8.00) + arepitas-choclo ($6.00, cost $2.00) + malta-leche-condensada ($4.50, cost $1.50)
  // gross = $31.00, combo_discount = $1.50, netRevenue = $29.50, cogs = $11.50 -> grossProfit MUST be $18.00 (NOT $19.50!)
  const comboOrdRes = await apiJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify({
      idempotency_key: crypto.randomUUID(),
      customer_name: 'Finance Combo',
      items: [
        {
          product_id: 'paisa-montanera',
          quantity: 1,
          combo_children: [
            { product_id: 'arepitas-choclo' },
            { product_id: 'malta-leche-condensada' },
          ],
        },
      ],
    }),
  });
  assert.equal(comboOrdRes.status, 201);
  const comboOrderId = comboOrdRes.data.order.id;
  assert.equal(comboOrdRes.data.order.total_amount, 29.5);
  assert.equal(comboOrdRes.data.order.combo_discount, 1.5);
  const parentItem = comboOrdRes.data.order.items.find((i) => i.product_id === 'paisa-montanera');
  assert.equal(parentItem?.unit_cost_snapshot, 8.0);

  for (const nextStatus of ['IN_PREP', 'READY', 'SERVED']) {
    const step = await apiJson(`/api/orders/${comboOrderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    assert.equal(step.status, 200);
  }

  // C. Mutate products.unit_cost AFTER sale -> historical unit_cost_snapshot MUST NOT change!
  const bumpCost = await apiJson('/api/finance/costs/paisa-montanera', {
    method: 'PATCH',
    body: JSON.stringify({ unit_cost: 15.0 }),
  });
  assert.equal(bumpCost.status, 200);
  assert.equal(bumpCost.data.product.unit_cost, 15.0);

  // Expenses CRUD
  const expCreate = await apiJson('/api/finance/expenses', {
    method: 'POST',
    body: JSON.stringify({
      category: 'merma',
      description: 'Aceite descartado',
      amount: 5.0,
      expense_date: todayBogota,
    }),
  });
  assert.equal(expCreate.status, 201);
  const expenseId = expCreate.data.expense.id;

  const expList = await apiJson(`/api/finance/expenses?from=${todayBogota}&to=${todayBogota}`);
  assert.equal(expList.status, 200);
  assert.equal(expList.data.total, 5.0);

  // Report check: historical COGS MUST still be $11.50 (NOT $18.50!), grossProfit MUST be $18.00 (prorated net minus cogs!), netProfit = 18.00 - 5.00 = 13.00
  const reportAfter = await apiJson(
    `/api/finance/report?from=${todayBogota}&to=${todayBogota}&tz=America/Bogota`
  );
  assert.equal(reportAfter.status, 200);
  assert.equal(reportAfter.data.summary.cogs, 11.5);
  assert.equal(reportAfter.data.summary.revenueWithCost, 29.5);
  assert.equal(reportAfter.data.summary.grossProfit, 18.0);
  assert.equal(reportAfter.data.summary.totalExpenses, 5.0);
  assert.equal(reportAfter.data.summary.netProfit, 13.0);

  // CANCELLED churros-criollos from test 6B MUST remain excluded from byProduct
  assert.equal(
    reportAfter.data.byProduct.some((p) => p.product_id === 'churros-criollos'),
    false
  );

  // Delete expense and verify 404 on second delete
  const expDel = await apiJson(`/api/finance/expenses/${expenseId}`, { method: 'DELETE' });
  assert.equal(expDel.status, 200);
  const expDelAgain = await apiJson(`/api/finance/expenses/${expenseId}`, { method: 'DELETE' });
  assert.equal(expDelAgain.status, 404);
});
