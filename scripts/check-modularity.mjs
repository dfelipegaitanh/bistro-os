#!/usr/bin/env node
/**
 * Gate Anti-Monolito para Bistro OS (Next.js App Router + PostgreSQL/PGlite).
 *
 * Uso:
 *   npm run check:modularity          # Modo ratchet (falla solo en violaciones nuevas o regresiones del baseline)
 *   npm run check:modularity --strict # Falla también por deuda heredada en RATCHET_BASELINE
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STRICT = process.argv.includes('--strict');

const SCAN_DIRS = ['app', 'lib', 'scripts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs']);

const EXCLUDED_PATTERNS = [
  /^lib\/recipes\/data\//,
  /^scripts\/seed\.ts$/,
  /^scripts\/check-modularity\.mjs$/,
  /^types\//,
  /\.d\.ts$/,
];

/**
 * Topes de líneas totales (wc -l style) por capa arquitectónica.
 */
const LAYER_LIMITS = {
  'api-route': { warn: 100, block: 150 },
  page: { warn: 200, block: 300 },
  'ui-or-hook': { warn: 250, block: 350 },
  lib: { warn: 250, block: 400 },
};

/**
 * Deuda heredada congelada al momento de activar el gate (2026-12-31).
 * Ningún archivo aquí puede CRECER por encima de su baseline sin refactorizar.
 */
const RATCHET_BASELINE = {
  'lib/db/queries.ts': 1822,
  'app/kitchen/page.tsx': 690,
  'lib/kiosk/cart.ts': 610,
  'app/recipes/prep/page.tsx': 565,
  'lib/finance/analytics.ts': 549,
  'lib/recipes/prepCalculator.ts': 486,
  'app/kiosk/_hooks/useKioskCart.ts': 479,
  'app/kiosk/page.tsx': 459,
  'app/admin/_components/AdminCatalogPanel.tsx': 437,
  'app/kitchen/_components/RecipeQuickDrawer.tsx': 427,
  'app/finance/page.tsx': 353,
  'app/board/page.tsx': 302,
};

function classifyLayer(relPath) {
  if (/^app\/api\/.*\/route\.(ts|js)$/.test(relPath)) return 'api-route';
  if (/^app\/.*\/page\.(tsx|jsx|ts|js)$/.test(relPath) || /^app\/page\.(tsx|jsx|ts|js)$/.test(relPath)) {
    return 'page';
  }
  if (/^app\/.*\/_(components|hooks)\//.test(relPath)) return 'ui-or-hook';
  return 'lib';
}

function isExcluded(relPath) {
  return EXCLUDED_PATTERNS.some((re) => re.test(relPath));
}

function countLines(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  if (content.length === 0) return 0;
  // Igual que `wc -l`: cuenta saltos de línea
  let count = 0;
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) count++;
  }
  return count;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d)));

const failures = [];
const baselineDebt = [];
const warnings = [];
const shrunk = [];

for (const absPath of files) {
  const relPath = path.relative(ROOT, absPath).split(path.sep).join('/');
  if (isExcluded(relPath)) continue;

  const layer = classifyLayer(relPath);
  const limits = LAYER_LIMITS[layer];
  const lines = countLines(absPath);
  const base = RATCHET_BASELINE[relPath];

  if (base !== undefined) {
    if (lines > base) {
      failures.push({ relPath, layer, lines, limit: limits.block, reason: `creció sobre baseline (${base} → ${lines})` });
    } else if (lines > limits.block) {
      if (lines < base) shrunk.push({ relPath, layer, lines, base });
      baselineDebt.push({ relPath, layer, lines, limit: limits.block, base });
    } else if (lines > limits.warn) {
      shrunk.push({ relPath, layer, lines, base });
      warnings.push({ relPath, layer, lines, limit: limits.warn });
    } else {
      shrunk.push({ relPath, layer, lines, base });
    }
    continue;
  }

  if (lines > limits.block) {
    failures.push({ relPath, layer, lines, limit: limits.block, reason: `supera bloqueo (${limits.block})` });
  } else if (lines > limits.warn) {
    warnings.push({ relPath, layer, lines, limit: limits.warn });
  }
}

console.log('=== Gate Anti-Monolito (Bistro OS) ===');
console.log(`Modo: ${STRICT ? 'STRICT' : 'RATCHET'} | Archivos evaluados: ${files.length}`);

if (shrunk.length > 0) {
  console.log('\n🎉 Archivos que bajaron respecto al baseline (actualiza RATCHET_BASELINE):');
  for (const s of shrunk) {
    console.log(`  - ${s.relPath}: ${s.base} → ${s.lines} (${s.layer})`);
  }
}

if (warnings.length > 0) {
  console.log(`\n🟡 Alertas (${warnings.length}):`);
  for (const w of warnings.sort((a, b) => b.lines - a.lines)) {
    console.log(`  - ${w.relPath}: ${w.lines} líneas (alerta > ${w.limit}, capa: ${w.layer})`);
  }
}

if (baselineDebt.length > 0) {
  console.log(`\n🧊 Deuda heredada congelada (${baselineDebt.length}):`);
  for (const b of baselineDebt.sort((a, b) => b.lines - a.lines)) {
    console.log(`  - ${b.relPath}: ${b.lines}/${b.base} líneas (bloqueo > ${b.limit}, capa: ${b.layer})`);
  }
}

if (failures.length > 0) {
  console.log(`\n🔴 Violaciones bloqueantes (${failures.length}):`);
  for (const f of failures.sort((a, b) => b.lines - a.lines)) {
    console.log(`  - ${f.relPath}: ${f.lines} líneas — ${f.reason} (capa: ${f.layer})`);
  }
  process.exit(1);
}

if (STRICT && baselineDebt.length > 0) {
  console.log('\n🔴 Modo --strict: hay deuda heredada por encima del límite de bloqueo.');
  process.exit(1);
}

console.log('\n✅ Gate aprobado (sin violaciones nuevas ni regresiones del baseline).');
