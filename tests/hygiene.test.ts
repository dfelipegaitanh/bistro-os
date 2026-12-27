import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RECIPE_CATEGORIES } from '../lib/recipes/index.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function parseSchemaColumns(schemaSql: string): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  const tableRegex = /CREATE TABLE IF NOT EXISTS\s+(\w+)\s*\(([\s\S]*?)\);/gi;
  let match: RegExpExecArray | null;
  while ((match = tableRegex.exec(schemaSql)) !== null) {
    const tableName = match[1];
    const body = match[2];
    const cols = new Set<string>();
    for (const rawLine of body.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('--') || /^(PRIMARY|FOREIGN|UNIQUE|CHECK|CONSTRAINT)\b/i.test(line)) {
        continue;
      }
      const colMatch = line.match(/^(\w+)\s+/);
      if (colMatch) cols.add(colMatch[1]);
    }
    tables.set(tableName, cols);
  }
  return tables;
}

test('app/db/page.tsx SQL shortcuts only reference real columns defined in lib/db/schema.sql', () => {
  const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'schema.sql'), 'utf8');
  const dbPageSource = fs.readFileSync(path.join(ROOT_DIR, 'app', 'db', 'page.tsx'), 'utf8');

  const schemaCols = parseSchemaColumns(schemaSql);
  const ordersCols = schemaCols.get('orders');
  assert.ok(ordersCols, 'orders table must exist in schema.sql');
  assert.ok(ordersCols.has('customer_name'), 'orders table must include customer_name');
  assert.equal(ordersCols.has('table_id'), false, 'orders table must not have legacy table_id');

  assert.doesNotMatch(dbPageSource, /\btable_id\b/, 'app/db/page.tsx must not reference nonexistent table_id');

  // Extract single-table SELECT shortcuts from setCustomSql("SELECT ... FROM <table> ...")
  const sqlRegex = /setCustomSql\("SELECT\s+([\s\S]*?)\s+FROM\s+(\w+)(?:\s+(\w+))?/g;
  const queriesFound: Array<{ selectClause: string; table: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = sqlRegex.exec(dbPageSource)) !== null) {
    queriesFound.push({ selectClause: match[1], table: match[2] });
  }
  assert.ok(queriesFound.length >= 3, 'Expected at least 3 quick SQL shortcuts in app/db/page.tsx');

  for (const { selectClause, table } of queriesFound) {
    const cols = schemaCols.get(table);
    assert.ok(cols, `Quick SQL references unknown table: ${table}`);
    // Validate unqualified column identifiers on single-table queries
    if (!selectClause.includes('.')) {
      for (const expr of selectClause.split(',')) {
        const colName = expr.trim().split(/\s+/)[0];
        assert.ok(
          cols.has(colName),
          `Quick SQL on "${table}" references unknown column "${colName}"`
        );
      }
    }
  }
});

test('app/page.tsx reflects dynamic category count (7 including pizzas) matching seed.sql', () => {
  const homeSource = fs.readFileSync(path.join(ROOT_DIR, 'app', 'page.tsx'), 'utf8');
  const seedSql = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'seed.sql'), 'utf8');

  const catBlockMatch = seedSql.match(/INSERT INTO categories[\s\S]*?VALUES([\s\S]*?)ON CONFLICT/i);
  assert.ok(catBlockMatch, 'Could not locate categories INSERT block in seed.sql');
  const seedCategories = Array.from(catBlockMatch[1].matchAll(/^\s*\('([^']+)'/gm), (m) => m[1]);

  assert.equal(RECIPE_CATEGORIES.length, seedCategories.length);
  assert.equal(RECIPE_CATEGORIES.length, 7);
  assert.doesNotMatch(homeSource, /las\s+6\s+categor/i, 'app/page.tsx must not hardcode 6 categories');
  assert.match(homeSource, /RECIPE_CATEGORIES\.length/, 'app/page.tsx must render dynamic RECIPE_CATEGORIES.length');
  assert.match(homeSource, /pizzas/i, 'app/page.tsx kiosk card must mention pizzas');
});

test('app/kiosk/page.tsx header links target existing App Router pages', () => {
  const kioskSource = fs.readFileSync(path.join(ROOT_DIR, 'app', 'kiosk', 'page.tsx'), 'utf8');
  const headerMatch = kioskSource.match(/<header[\s\S]*?<\/header>/);
  assert.ok(headerMatch, 'Could not locate <header> in app/kiosk/page.tsx');

  const hrefs = Array.from(headerMatch[0].matchAll(/href="([^"]+)"/g), (m) => m[1]);
  assert.ok(hrefs.includes('/'), 'Kiosk header should link to /');
  assert.ok(hrefs.includes('/recipes'), 'Kiosk header should link to /recipes');
  assert.ok(hrefs.includes('/kitchen'), 'Kiosk header should link to /kitchen');

  for (const href of hrefs) {
    const pageFile =
      href === '/'
        ? path.join(ROOT_DIR, 'app', 'page.tsx')
        : path.join(ROOT_DIR, 'app', ...href.replace(/^\//, '').split('/'), 'page.tsx');
    assert.ok(fs.existsSync(pageFile), `Kiosk header links to missing route ${href} (${pageFile})`);
  }
});
