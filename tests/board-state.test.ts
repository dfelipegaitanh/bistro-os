import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { OrderSummary } from '../types/domain.ts';
import {
  READY_HIGHLIGHT_MS,
  didTransitionToReady,
  partitionBoardOrders,
  toPublicBoardTicket,
} from '../lib/board/boardState.ts';
import {
  applyOrderCreatedEvent,
  applyOrderStatusChangedEvent,
} from '../lib/kitchen/orderLifecycle.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function makeOrder(
  overrides: Partial<OrderSummary> & Pick<OrderSummary, 'id' | 'order_number' | 'status'>
): OrderSummary {
  return {
    idempotency_key: `secret-idem-${overrides.id}`,
    customer_name: 'Sofía',
    combo_discount: 1.5,
    total_amount: 26.0,
    items: [
      {
        id: `item-${overrides.id}`,
        product_id: 'bogotana-clasica',
        product_name: 'La Bogotana Clásica 2.0',
        quantity: 1,
        unit_price: 16.5,
        subtotal: 16.5,
      },
    ],
    created_at: '2026-12-27T12:00:00.000Z',
    updated_at: '2026-12-27T12:00:00.000Z',
    ...overrides,
  };
}

test('toPublicBoardTicket strips prices, items, idempotency_key, and rating_token and drops non-active statuses', () => {
  const orderWithSecret = {
    ...makeOrder({ id: 'o1', order_number: 101, status: 'READY', customer_name: 'Mateo' }),
    rating_token: 'private-rating-uuid',
  } as OrderSummary;

  const ticket = toPublicBoardTicket(orderWithSecret);
  assert.ok(ticket, 'READY order must project into a public ticket');
  assert.deepEqual(Object.keys(ticket).sort(), [
    'created_at',
    'customer_name',
    'id',
    'order_number',
    'status',
    'updated_at',
  ]);
  assert.equal('total_amount' in ticket, false);
  assert.equal('combo_discount' in ticket, false);
  assert.equal('idempotency_key' in ticket, false);
  assert.equal('items' in ticket, false);
  assert.equal('rating_token' in ticket, false);

  assert.equal(
    toPublicBoardTicket(makeOrder({ id: 'o2', order_number: 102, status: 'SERVED' })),
    null
  );
  assert.equal(
    toPublicBoardTicket(makeOrder({ id: 'o3', order_number: 103, status: 'CANCELLED' })),
    null
  );
});

test('partitionBoardOrders separates preparing (PENDING/IN_PREP oldest-first) and ready (updated_at DESC)', () => {
  const orders: OrderSummary[] = [
    makeOrder({
      id: 'p-later',
      order_number: 105,
      status: 'PENDING',
      created_at: '2026-12-27T12:05:00.000Z',
    }),
    makeOrder({
      id: 'p-earlier',
      order_number: 102,
      status: 'IN_PREP',
      created_at: '2026-12-27T12:02:00.000Z',
    }),
    makeOrder({
      id: 'r-older',
      order_number: 101,
      status: 'READY',
      updated_at: '2026-12-27T12:03:00.000Z',
    }),
    makeOrder({
      id: 'r-newest',
      order_number: 104,
      status: 'READY',
      updated_at: '2026-12-27T12:06:00.000Z',
    }),
    makeOrder({ id: 'served', order_number: 99, status: 'SERVED' }),
    makeOrder({ id: 'cancelled', order_number: 100, status: 'CANCELLED' }),
  ];

  const { preparing, ready } = partitionBoardOrders(orders);
  assert.deepEqual(
    preparing.map((t) => t.id),
    ['p-earlier', 'p-later']
  );
  assert.deepEqual(
    ready.map((t) => t.id),
    ['r-newest', 'r-older']
  );
});

test('didTransitionToReady triggers only on genuine transitions into READY and READY_HIGHLIGHT_MS is 8000ms', () => {
  assert.equal(READY_HIGHLIGHT_MS, 8000);

  const existingInPrep = makeOrder({ id: 'o1', order_number: 101, status: 'IN_PREP' });
  const existingReady = makeOrder({ id: 'o2', order_number: 102, status: 'READY' });

  // IN_PREP -> READY triggers highlight
  assert.equal(
    didTransitionToReady([existingInPrep, existingReady], {
      order_id: 'o1',
      old_status: 'IN_PREP',
      new_status: 'READY',
    }),
    true
  );

  // Reopen SERVED -> READY (absent from prevOrders) triggers highlight
  assert.equal(
    didTransitionToReady([existingInPrep, existingReady], {
      order_id: 'o3',
      old_status: 'SERVED',
      new_status: 'READY',
    }),
    true
  );

  // Already READY -> no duplicate flash/chime
  assert.equal(
    didTransitionToReady([existingInPrep, existingReady], {
      order_id: 'o2',
      old_status: 'IN_PREP',
      new_status: 'READY',
    }),
    false
  );
  assert.equal(
    didTransitionToReady([existingInPrep], {
      order_id: 'o1',
      old_status: 'READY',
      new_status: 'READY',
    }),
    false
  );

  // Other target statuses do not highlight
  assert.equal(
    didTransitionToReady([existingInPrep], {
      order_id: 'o1',
      old_status: 'PENDING',
      new_status: 'IN_PREP',
    }),
    false
  );
  assert.equal(
    didTransitionToReady([existingReady], {
      order_id: 'o2',
      old_status: 'READY',
      new_status: 'SERVED',
    }),
    false
  );
});

test('board handles full SSE lifecycle including Undo (READY -> IN_PREP) and Reopen (SERVED -> READY)', () => {
  const order = makeOrder({
    id: 'o-live',
    order_number: 110,
    status: 'PENDING',
    customer_name: 'Valeria',
  });

  // 1. Created -> appears in Preparing
  let state = applyOrderCreatedEvent([], order);
  assert.deepEqual(partitionBoardOrders(state).preparing.map((t) => t.order_number), [110]);
  assert.deepEqual(partitionBoardOrders(state).ready, []);

  // 2. Moves to READY -> jumps to Ready
  const toReady = {
    order_id: order.id,
    old_status: 'IN_PREP' as const,
    new_status: 'READY' as const,
    order: { ...order, status: 'READY' as const, updated_at: '2026-12-27T12:04:00.000Z' },
  };
  assert.equal(didTransitionToReady(state, toReady), true);
  state = applyOrderStatusChangedEvent(state, toReady).orders;
  assert.deepEqual(partitionBoardOrders(state).preparing, []);
  assert.deepEqual(partitionBoardOrders(state).ready.map((t) => t.order_number), [110]);

  // 3. Undo READY -> IN_PREP -> moves back to Preparing
  state = applyOrderStatusChangedEvent(state, {
    order_id: order.id,
    new_status: 'IN_PREP',
    order: { ...order, status: 'IN_PREP' },
  }).orders;
  assert.deepEqual(partitionBoardOrders(state).preparing.map((t) => t.order_number), [110]);
  assert.deepEqual(partitionBoardOrders(state).ready, []);

  // 4. Served -> disappears completely
  state = applyOrderStatusChangedEvent(state, {
    order_id: order.id,
    new_status: 'SERVED',
  }).orders;
  assert.deepEqual(partitionBoardOrders(state).preparing, []);
  assert.deepEqual(partitionBoardOrders(state).ready, []);

  // 5. Reopened SERVED -> READY -> reinserted into Ready with highlight
  const reopened = {
    order_id: order.id,
    old_status: 'SERVED' as const,
    new_status: 'READY' as const,
    order: { ...order, status: 'READY' as const, updated_at: '2026-12-27T12:07:00.000Z' },
  };
  assert.equal(didTransitionToReady(state, reopened), true);
  state = applyOrderStatusChangedEvent(state, reopened).orders;
  assert.deepEqual(partitionBoardOrders(state).ready.map((t) => t.order_number), [110]);
});

test('/board route and navigation links from / and /kitchen are wired without leaking prices or private fields', () => {
  const boardPagePath = path.join(ROOT_DIR, 'app', 'board', 'page.tsx');
  const boardColumnPath = path.join(ROOT_DIR, 'app', 'board', '_components', 'BoardColumn.tsx');
  const homePagePath = path.join(ROOT_DIR, 'app', 'page.tsx');
  const kitchenPagePath = path.join(ROOT_DIR, 'app', 'kitchen', 'page.tsx');

  assert.ok(fs.existsSync(boardPagePath), 'app/board/page.tsx must exist');
  assert.ok(fs.existsSync(boardColumnPath), 'app/board/_components/BoardColumn.tsx must exist');

  const boardSrc = fs.readFileSync(boardPagePath, 'utf8');
  const columnSrc = fs.readFileSync(boardColumnPath, 'utf8');
  const homeSrc = fs.readFileSync(homePagePath, 'utf8');
  const kitchenSrc = fs.readFileSync(kitchenPagePath, 'utf8');

  assert.match(boardSrc, /createRealtimeSubscription/);
  assert.match(boardSrc, /wakeLockManager/);
  assert.match(boardSrc, /playOrderChime/);
  assert.doesNotMatch(boardSrc, /rating_token|total_amount|combo_discount/);
  assert.doesNotMatch(columnSrc, /rating_token|total_amount|combo_discount/);

  assert.match(homeSrc, /href="\/board"/);
  assert.match(kitchenSrc, /href="\/board"/);
});
