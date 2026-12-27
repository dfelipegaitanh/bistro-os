import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { OrderStatus, OrderSummary } from '../types/domain.ts';
import {
  UNDO_TOAST_DURATION_MS,
  VALID_ORDER_TRANSITIONS,
  applyOrderCreatedEvent,
  applyOrderStatusChangedEvent,
  canReopenOrder,
  canUndoTransition,
  isActiveOrderStatus,
  isValidOrderTransition,
  parseHistoryLimit,
} from '../lib/kitchen/orderLifecycle.ts';

function makeOrder(
  overrides: Partial<OrderSummary> & Pick<OrderSummary, 'id' | 'order_number' | 'status'>
): OrderSummary {
  return {
    idempotency_key: `key-${overrides.id}`,
    customer_name: 'Cliente',
    combo_discount: 0,
    total_amount: 16.5,
    items: [],
    created_at: '2026-12-27T12:00:00.000Z',
    updated_at: '2026-12-27T12:00:00.000Z',
    ...overrides,
  };
}

test('VALID_ORDER_TRANSITIONS enforces rollback, SERVED -> READY reopen, and terminal CANCELLED', () => {
  const allStatuses: OrderStatus[] = ['PENDING', 'IN_PREP', 'READY', 'SERVED', 'CANCELLED'];

  const expectedAllowed: Record<OrderStatus, OrderStatus[]> = {
    PENDING: ['IN_PREP', 'CANCELLED'],
    IN_PREP: ['READY', 'PENDING', 'CANCELLED'],
    READY: ['SERVED', 'IN_PREP', 'CANCELLED'],
    SERVED: ['READY'],
    CANCELLED: [],
  };

  assert.deepEqual(VALID_ORDER_TRANSITIONS, expectedAllowed);

  for (const from of allStatuses) {
    for (const to of allStatuses) {
      const shouldAllow = from === to || expectedAllowed[from].includes(to);
      assert.equal(
        isValidOrderTransition(from, to),
        shouldAllow,
        `Transition ${from} -> ${to} expected ${shouldAllow}`
      );
    }
  }

  // CANCELLED must be strictly terminal
  assert.equal(canReopenOrder('SERVED'), true);
  assert.equal(canReopenOrder('CANCELLED'), false);
  assert.equal(canReopenOrder('PENDING'), false);
  assert.equal(canReopenOrder('IN_PREP'), false);
  assert.equal(canReopenOrder('READY'), false);
});

test('canUndoTransition allows reversing forward/reopen steps but never CANCELLED or no-ops', () => {
  assert.equal(UNDO_TOAST_DURATION_MS, 6000);
  assert.equal(canUndoTransition('PENDING', 'IN_PREP'), true);
  assert.equal(canUndoTransition('IN_PREP', 'READY'), true);
  assert.equal(canUndoTransition('READY', 'SERVED'), true);
  assert.equal(canUndoTransition('SERVED', 'READY'), true);

  assert.equal(canUndoTransition('PENDING', 'CANCELLED'), false);
  assert.equal(canUndoTransition('IN_PREP', 'CANCELLED'), false);
  assert.equal(canUndoTransition('READY', 'CANCELLED'), false);
  assert.equal(canUndoTransition('READY', 'READY'), false);
});

test('parseHistoryLimit clamps cleanly between 1 and 100 with default 30', () => {
  assert.equal(parseHistoryLimit(null), 30);
  assert.equal(parseHistoryLimit(''), 30);
  assert.equal(parseHistoryLimit('abc'), 30);
  assert.equal(parseHistoryLimit('0'), 1);
  assert.equal(parseHistoryLimit('-5'), 1);
  assert.equal(parseHistoryLimit('25'), 25);
  assert.equal(parseHistoryLimit('25.9'), 25);
  assert.equal(parseHistoryLimit('500'), 100);
});

test('applyOrderCreatedEvent appends active orders chronologically, deduplicates, and ignores non-active', () => {
  const o1 = makeOrder({
    id: 'o1',
    order_number: 101,
    status: 'PENDING',
    created_at: '2026-12-27T12:05:00.000Z',
  });
  const o2 = makeOrder({
    id: 'o2',
    order_number: 102,
    status: 'PENDING',
    created_at: '2026-12-27T12:01:00.000Z',
  });
  const served = makeOrder({ id: 'o3', order_number: 103, status: 'SERVED' });

  let list = applyOrderCreatedEvent([], o1);
  assert.deepEqual(list.map((o) => o.id), ['o1']);

  // Duplicate ID is ignored
  assert.equal(applyOrderCreatedEvent(list, o1), list);

  // Earlier created_at inserts in chronological order
  list = applyOrderCreatedEvent(list, o2);
  assert.deepEqual(list.map((o) => o.id), ['o2', 'o1']);

  // Non-active order ignored
  assert.equal(applyOrderCreatedEvent(list, served), list);
  assert.equal(isActiveOrderStatus('READY'), true);
  assert.equal(isActiveOrderStatus('CANCELLED'), false);
});

test('applyOrderStatusChangedEvent updates in place, removes SERVED/CANCELLED, reinserts reopened orders, and flags refetch when order payload absent', () => {
  const o1 = makeOrder({
    id: 'o1',
    order_number: 101,
    status: 'PENDING',
    created_at: '2026-12-27T12:00:00.000Z',
  });
  const o2 = makeOrder({
    id: 'o2',
    order_number: 102,
    status: 'READY',
    created_at: '2026-12-27T12:02:00.000Z',
  });

  // 1. Active update in place
  const step1 = applyOrderStatusChangedEvent([o1, o2], {
    order_id: 'o1',
    new_status: 'IN_PREP',
    updated_at: '2026-12-27T12:03:00.000Z',
  });
  assert.equal(step1.needsRefetch, false);
  assert.equal(step1.orders.find((o) => o.id === 'o1')?.status, 'IN_PREP');
  assert.equal(step1.orders.find((o) => o.id === 'o1')?.updated_at, '2026-12-27T12:03:00.000Z');

  // 2. Removal on SERVED
  const step2 = applyOrderStatusChangedEvent(step1.orders, {
    order_id: 'o2',
    new_status: 'SERVED',
  });
  assert.equal(step2.needsRefetch, false);
  assert.deepEqual(step2.orders.map((o) => o.id), ['o1']);

  // 3. Reopen SERVED -> READY with full order payload reinserts o2 in chronological position
  const reopenedO2 = { ...o2, status: 'READY' as const, updated_at: '2026-12-27T12:04:00.000Z' };
  const step3 = applyOrderStatusChangedEvent(step2.orders, {
    order_id: 'o2',
    new_status: 'READY',
    order: reopenedO2,
  });
  assert.equal(step3.needsRefetch, false);
  assert.deepEqual(step3.orders.map((o) => o.id), ['o1', 'o2']);
  assert.equal(step3.orders[1].status, 'READY');

  // 4. Removal on CANCELLED
  const step4 = applyOrderStatusChangedEvent(step3.orders, {
    order_id: 'o1',
    new_status: 'CANCELLED',
  });
  assert.equal(step4.needsRefetch, false);
  assert.deepEqual(step4.orders.map((o) => o.id), ['o2']);

  // 5. Missing active order WITHOUT payload.order triggers needsRefetch fallback
  const step5 = applyOrderStatusChangedEvent(step4.orders, {
    order_id: 'o999',
    new_status: 'READY',
  });
  assert.equal(step5.needsRefetch, true);
  assert.deepEqual(step5.orders.map((o) => o.id), ['o2']);
});

test('app/kitchen/** never uses blocking window.confirm for order cancellation', () => {
  const kitchenDir = path.resolve(import.meta.dirname, '..', 'app', 'kitchen');
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  for (const file of walk(kitchenDir)) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /\bwindow\.confirm\s*\(/, `Prohibited window.confirm in ${file}`);
  }
});
