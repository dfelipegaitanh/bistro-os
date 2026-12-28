import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { computeUnitCostSnapshot, parseNullableCost } from '../lib/finance/costSnapshot.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('parseNullableCost strictly preserves null and rejects negative/non-finite values', () => {
  assert.equal(parseNullableCost(null), null);
  assert.equal(parseNullableCost(undefined), null);
  assert.equal(parseNullableCost(''), null);
  assert.equal(parseNullableCost(-1), null);
  assert.equal(parseNullableCost(Number.NaN), null);
  assert.equal(parseNullableCost(Number.POSITIVE_INFINITY), null);

  assert.equal(parseNullableCost(0), 0);
  assert.equal(parseNullableCost('0'), 0);
  assert.equal(parseNullableCost('8.456'), 8.46);
  assert.equal(parseNullableCost(6.5), 6.5);
});

test('computeUnitCostSnapshot keeps NULL when product cost is pending and adds confirmed extra costs otherwise', () => {
  // Missing product cost MUST stay null even if extras exist (never fake 100% margin)
  assert.equal(computeUnitCostSnapshot(null, []), null);
  assert.equal(computeUnitCostSnapshot(null, [{ unitCost: 1.25 }]), null);
  assert.equal(computeUnitCostSnapshot(undefined, [{ unitCost: 0.5 }]), null);

  // Known product cost with no extra cost defined
  assert.equal(computeUnitCostSnapshot(8.5, []), 8.5);
  assert.equal(computeUnitCostSnapshot('8.50', [{ unitCost: undefined }]), 8.5);

  // Known product cost + confirmed extra unit costs
  assert.equal(
    computeUnitCostSnapshot(8.5, [{ unitCost: 0.75 }, { unitCost: 1.1 }]),
    10.35
  );
  // Zero cost is distinct from NULL when explicitly entered as 0
  assert.equal(computeUnitCostSnapshot(0, []), 0);
});

test('schema v8 DDL and createOrderAtomic snapshot contracts are wired without re-seeding existing products', () => {
  const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'schema.sql'), 'utf8');
  const dbIndexSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'index.ts'), 'utf8');
  const queriesSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'queries.ts'), 'utf8');
  const domainSrc = fs.readFileSync(path.join(ROOT_DIR, 'types', 'domain.ts'), 'utf8');
  const cartSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'kiosk', 'cart.ts'), 'utf8');

  // schema.sql has unit_cost, unit_cost_snapshot, expenses table + CHECK + index
  assert.match(schemaSql, /\bunit_cost\s+DECIMAL\(10,\s*2\)\s+CHECK\s*\(unit_cost\s*>=\s*0\)/i);
  assert.match(schemaSql, /\bunit_cost_snapshot\s+DECIMAL\(10,\s*2\)\s+CHECK\s*\(unit_cost_snapshot\s*>=\s*0\)/i);
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS expenses/i);
  assert.match(schemaSql, /idx_expenses_date/i);

  // lib/db/index.ts is v8 with DDL-only guard on populated products table
  assert.match(dbIndexSrc, /CURRENT_SCHEMA_VERSION\s*=\s*8/);
  assert.match(dbIndexSrc, /existingProductCount\s*===\s*0/);
  assert.match(dbIndexSrc, /CREATE TABLE IF NOT EXISTS expenses/i);

  // Types and ExtraOption
  assert.match(domainSrc, /unit_cost\?:\s*number\s*\|\s*null/);
  assert.match(domainSrc, /unit_cost_snapshot\?:\s*number\s*\|\s*null/);
  assert.match(cartSrc, /unitCost\?:\s*number/);

  // createOrderAtomic captures unit_cost_snapshot on BOTH parent and combo children
  assert.match(queriesSrc, /computeUnitCostSnapshot\(prod\.unit_cost/);
  assert.match(queriesSrc, /computeUnitCostSnapshot\(\s*childProd\.unit_cost/);
  assert.match(queriesSrc, /INSERT INTO order_items[\s\S]*unit_cost_snapshot/i);
});
