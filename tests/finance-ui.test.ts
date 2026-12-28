import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('/finance route, 7 subcomponents, SSE wiring, and links from /admin and / exist', () => {
  const expectedFiles = [
    'app/finance/page.tsx',
    'app/finance/_components/FinanceSummaryCards.tsx',
    'app/finance/_components/ProductProfitTable.tsx',
    'app/finance/_components/MenuMatrixChart.tsx',
    'app/finance/_components/HourlySalesChart.tsx',
    'app/finance/_components/ProductCostsPanel.tsx',
    'app/finance/_components/ExpensesPanel.tsx',
    'app/finance/_components/WhatIfSimulator.tsx',
  ];

  for (const rel of expectedFiles) {
    assert.ok(fs.existsSync(path.join(ROOT_DIR, rel)), `Missing file: ${rel}`);
  }

  const pageSrc = fs.readFileSync(path.join(ROOT_DIR, 'app', 'finance', 'page.tsx'), 'utf8');
  const tableSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'finance', '_components', 'ProductProfitTable.tsx'),
    'utf8'
  );
  const simSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'finance', '_components', 'WhatIfSimulator.tsx'),
    'utf8'
  );
  const costsSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'finance', '_components', 'ProductCostsPanel.tsx'),
    'utf8'
  );
  const adminSrc = fs.readFileSync(path.join(ROOT_DIR, 'app', 'admin', 'page.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(ROOT_DIR, 'app', 'page.tsx'), 'utf8');

  // Main /finance page wires SSE, presets, and all APIs
  assert.match(pageSrc, /createRealtimeSubscription/);
  assert.match(pageSrc, /ORDER_CREATED/);
  assert.match(pageSrc, /ORDER_STATUS_CHANGED/);
  assert.match(pageSrc, /RATING_SUBMITTED/);
  assert.match(pageSrc, /\/api\/finance\/report/);
  assert.match(pageSrc, /\/api\/finance\/expenses/);
  assert.match(pageSrc, /Últimos 7 días/);
  assert.match(pageSrc, /Este mes/);

  // CSV export, pending cost label, What-If non-mutating + /admin link
  assert.match(tableSrc, /buildCsvExport/);
  assert.match(tableSrc, /Costo pendiente/);
  assert.match(tableSrc, /\/recipes\//);
  assert.match(simSrc, /simulateWhatIf/);
  assert.match(simSrc, /href="\/admin"/);
  assert.doesNotMatch(simSrc, /fetch\(/, 'WhatIfSimulator must never mutate the DB');

  // Costs panel supports inline PATCH and pending filter
  assert.match(costsSrc, /\/api\/finance\/costs\//);
  assert.match(costsSrc, /method:\s*'PATCH'/);
  assert.match(costsSrc, /solo pendientes/i);

  // Links from /admin and /
  assert.match(adminSrc, /href="\/finance"/);
  assert.match(homeSrc, /href="\/finance"/);
});
