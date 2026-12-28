import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  LOW_RATING_ALERT_THRESHOLD,
  MAX_RATING_COMMENT_LENGTH,
  MIN_RATING_VOTES,
  RATING_TAGS,
  buildRatingsSummary,
  getRatingEligibilityStatus,
  shouldShowRatingBadge,
  validateRatingPayload,
} from '../lib/ratings/ratings.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('RATING_TAGS, MIN_RATING_VOTES, and MAX_RATING_COMMENT_LENGTH match plan v3.5 contracts', () => {
  assert.equal(MIN_RATING_VOTES, 3);
  assert.equal(MAX_RATING_COMMENT_LENGTH, 240);
  assert.equal(LOW_RATING_ALERT_THRESHOLD, 3.5);
  assert.deepEqual([...RATING_TAGS], [
    'Brutal',
    'Porción top',
    'Buen precio',
    'Llegó frío',
    'Muy salado',
    'Tardó mucho',
  ]);
});

test('validateRatingPayload accepts valid payloads, deduplicates tags, and trims/caps comments at 240 chars', () => {
  const longComment = `  ${'A'.repeat(280)}  `;
  const valid = validateRatingPayload({
    orderStars: 5,
    orderComment: longComment,
    items: [
      {
        orderItemId: 'oi-1',
        stars: 4,
        tags: ['Brutal', 'Brutal', 'Porción top'],
        comment: '  Muy rica  ',
      },
      {
        orderItemId: 'oi-2',
        stars: 2,
        tags: ['Llegó frío'],
        comment: '   ',
      },
    ],
  });

  assert.equal(valid.valid, true);
  assert.ok(valid.data);
  assert.equal(valid.data.orderStars, 5);
  assert.equal(valid.data.orderComment?.length, 240);
  assert.equal(valid.data.items.length, 2);
  assert.deepEqual(valid.data.items[0], {
    orderItemId: 'oi-1',
    stars: 4,
    tags: ['Brutal', 'Porción top'],
    comment: 'Muy rica',
  });
  assert.deepEqual(valid.data.items[1], {
    orderItemId: 'oi-2',
    stars: 2,
    tags: ['Llegó frío'],
    comment: null,
  });

  // Order-only rating with omitted items is allowed
  const orderOnly = validateRatingPayload({ orderStars: 3 });
  assert.equal(orderOnly.valid, true);
  assert.deepEqual(orderOnly.data?.items, []);
});

test('validateRatingPayload rejects invalid stars, unknown tags, duplicate items, and malformed shapes', () => {
  const invalidCases: unknown[] = [
    null,
    'bad',
    [],
    {},
    { orderStars: 0 },
    { orderStars: 6 },
    { orderStars: 4.5 },
    { orderStars: '5' },
    { orderStars: 5, orderComment: 123 },
    { orderStars: 5, items: 'not-array' },
    { orderStars: 5, items: [{ orderItemId: '', stars: 4 }] },
    { orderStars: 5, items: [{ orderItemId: 'oi-1', stars: 0 }] },
    { orderStars: 5, items: [{ orderItemId: 'oi-1', stars: 6 }] },
    { orderStars: 5, items: [{ orderItemId: 'oi-1', stars: 4, tags: ['TagInventado'] }] },
    { orderStars: 5, items: [{ orderItemId: 'oi-1', stars: 4, tags: 'Brutal' }] },
    {
      orderStars: 5,
      items: [
        { orderItemId: 'oi-1', stars: 5 },
        { orderItemId: 'oi-1', stars: 3 },
      ],
    },
  ];

  for (const payload of invalidCases) {
    const res = validateRatingPayload(payload);
    assert.equal(res.valid, false, `Expected ${JSON.stringify(payload)} to fail validation`);
    assert.ok(res.error && res.error.length > 0);
  }
});

test('shouldShowRatingBadge enforces MIN_RATING_VOTES threshold (>= 3) and valid range', () => {
  assert.equal(shouldShowRatingBadge(5, 2), false);
  assert.equal(shouldShowRatingBadge(4.8, 0), false);
  assert.equal(shouldShowRatingBadge(null, 10), false);
  assert.equal(shouldShowRatingBadge(Number.NaN, 5), false);
  assert.equal(shouldShowRatingBadge(4.8, 3), true);
  assert.equal(shouldShowRatingBadge(3.9, 12), true);
  assert.equal(shouldShowRatingBadge(5.0, 1, 1), true);
});

test('getRatingEligibilityStatus handles all 4 states cleanly', () => {
  assert.equal(getRatingEligibilityStatus(null), 'NOT_FOUND');
  assert.equal(getRatingEligibilityStatus({ status: 'SERVED', alreadyRated: true }), 'ALREADY_RATED');
  assert.equal(getRatingEligibilityStatus({ status: 'CANCELLED', alreadyRated: false }), 'CANCELLED');
  assert.equal(getRatingEligibilityStatus({ status: 'PENDING', alreadyRated: false }), 'NOT_DELIVERED');
  assert.equal(getRatingEligibilityStatus({ status: 'IN_PREP', alreadyRated: false }), 'NOT_DELIVERED');
  assert.equal(getRatingEligibilityStatus({ status: 'READY', alreadyRated: false }), 'NOT_DELIVERED');
  assert.equal(getRatingEligibilityStatus({ status: 'SERVED', alreadyRated: false }), 'READY_TO_RATE');
});

test('buildRatingsSummary computes responseRate, topRated (>=3 votes), and lowRatedAlerts (<3.5★)', () => {
  const summary = buildRatingsSummary({
    avgOrderStars: '4.26',
    responseCount: 4,
    servedOrdersCount: 8,
    productRows: [
      { product_id: 'p1', product_name: 'Bogotana', category_id: 'burgers', avg_rating: 4.9, rating_count: 5 },
      { product_id: 'p2', product_name: 'Churros', category_id: 'desserts', avg_rating: 5.0, rating_count: 2 }, // <3 votes -> excluded!
      { product_id: 'p3', product_name: 'Salchipapa', category_id: 'salchipapas', avg_rating: 2.8, rating_count: 4 },
      { product_id: 'p4', product_name: 'Dog', category_id: 'dogs', avg_rating: 3.4, rating_count: 3 },
      { product_id: 'p5', product_name: 'Pizza', category_id: 'pizzas', avg_rating: 3.5, rating_count: 6 }, // exactly 3.5 -> NOT low alert
    ],
    recentFeedback: [],
  });

  assert.equal(summary.avgOrderStars, 4.3);
  assert.equal(summary.responseCount, 4);
  assert.equal(summary.responseRate, 50);

  // Churros (2 votes) MUST be excluded from both topRated and lowRatedAlerts
  assert.deepEqual(
    summary.topRated.map((p) => p.product_id),
    ['p1', 'p5', 'p4', 'p3']
  );
  assert.deepEqual(
    summary.lowRatedAlerts.map((p) => p.product_id),
    ['p3', 'p4']
  );
});

test('v7 DDL migration never re-runs seed.sql when products exist, and getKitchenOrders never exposes rating_token', () => {
  const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'schema.sql'), 'utf8');
  const dbIndexSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'index.ts'), 'utf8');
  const queriesSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'queries.ts'), 'utf8');
  const eventsSrc = fs.readFileSync(path.join(ROOT_DIR, 'types', 'events.ts'), 'utf8');

  assert.match(schemaSql, /rating_token\s+UUID\s+DEFAULT\s+gen_random_uuid\(\)/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS order_ratings/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS item_ratings/i);
  assert.match(schemaSql, /idx_orders_rating_token/i);
  assert.match(schemaSql, /idx_item_ratings_product/i);

  const versionMatch = dbIndexSrc.match(/CURRENT_SCHEMA_VERSION\s*=\s*(\d+)/);
  assert.ok(versionMatch && Number(versionMatch[1]) >= 7, 'CURRENT_SCHEMA_VERSION must be >= 7');
  assert.match(dbIndexSrc, /existingProductCount\s*===\s*0/);
  assert.match(dbIndexSrc, /UPDATE orders SET rating_token = gen_random_uuid\(\) WHERE rating_token IS NULL/i);

  assert.match(eventsSrc, /type:\s*'RATING_SUBMITTED'/);

  // Ensure getKitchenOrders SELECT does not include rating_token
  const kitchenFnMatch = queriesSrc.match(/export async function getKitchenOrders[\s\S]*?return ordersRes\.rows\.map/);
  assert.ok(kitchenFnMatch, 'Could not locate getKitchenOrders');
  assert.doesNotMatch(kitchenFnMatch[0], /rating_token/, 'getKitchenOrders must never expose rating_token');

  // Ensure getMenu aggregates item_ratings via LEFT JOIN
  const menuFnMatch = queriesSrc.match(/export async function getMenu[\s\S]*?return \{/);
  assert.ok(menuFnMatch, 'Could not locate getMenu');
  assert.match(menuFnMatch[0], /LEFT JOIN[\s\S]*item_ratings/i);
});
