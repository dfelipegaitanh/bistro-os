import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Product } from '../types/domain.ts';
import {
  computeAdminCatalogStats,
  filterAdminProducts,
  formatCad,
  parsePriceInput,
} from '../lib/admin/catalog.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'bogotana-clasica',
    category_id: 'burgers',
    category: 'Hamburguesas Criollas',
    name: 'La Bogotana Clásica 2.0',
    description: 'Carne Angus con queso doble crema y tártara',
    base_price: 16.5,
    is_available: true,
  },
  {
    id: 'chicharronera-bbq',
    category_id: 'burgers',
    category: 'Hamburguesas Criollas',
    name: 'La Chicharronera BBQ Panela',
    description: 'Panceta crocante en reducción de panela',
    base_price: 19.5,
    is_available: false,
  },
  {
    id: 'limonada-panela',
    category_id: 'drinks',
    category: 'Bebidas Artesanales',
    name: 'Limonada de Panela & Maracuyá',
    description: 'Refresco frío de panela orgánica',
    base_price: 5.5,
    is_available: false,
  },
  {
    id: 'pizza-pepperoni-doble',
    category_id: 'pizzas',
    category: 'Pizzas Carnívoras',
    name: 'La Doble Pepperoni Crocante',
    description: 'Masa artesanal clásica con pepperoni',
    base_price: 19.5,
    is_available: true,
  },
];

test('computeAdminCatalogStats tallies total, available, sold-out (86), and per-category breakdowns', () => {
  const stats = computeAdminCatalogStats(SAMPLE_PRODUCTS);
  assert.equal(stats.total, 4);
  assert.equal(stats.available, 2);
  assert.equal(stats.soldOut, 2);

  assert.deepEqual(stats.byCategory.burgers, { total: 2, available: 1, soldOut: 1 });
  assert.deepEqual(stats.byCategory.drinks, { total: 1, available: 0, soldOut: 1 });
  assert.deepEqual(stats.byCategory.pizzas, { total: 1, available: 1, soldOut: 0 });
});

test('filterAdminProducts filters by accent-insensitive search, category, and availability state', () => {
  // Accent-insensitive search ("maracuya" matches "Maracuyá", "clasica" matches "Clásica")
  assert.deepEqual(
    filterAdminProducts(SAMPLE_PRODUCTS, { search: 'maracuya' }).map((p) => p.id),
    ['limonada-panela']
  );
  assert.deepEqual(
    filterAdminProducts(SAMPLE_PRODUCTS, { search: 'CLASICA' }).map((p) => p.id),
    ['bogotana-clasica', 'pizza-pepperoni-doble']
  );

  // Category filter
  assert.deepEqual(
    filterAdminProducts(SAMPLE_PRODUCTS, { categoryId: 'burgers' }).map((p) => p.id),
    ['bogotana-clasica', 'chicharronera-bbq']
  );

  // Availability filter
  assert.deepEqual(
    filterAdminProducts(SAMPLE_PRODUCTS, { availability: 'SOLD_OUT' }).map((p) => p.id),
    ['chicharronera-bbq', 'limonada-panela']
  );
  assert.deepEqual(
    filterAdminProducts(SAMPLE_PRODUCTS, { availability: 'AVAILABLE' }).map((p) => p.id),
    ['bogotana-clasica', 'pizza-pepperoni-doble']
  );

  // Combined search + category + availability
  assert.deepEqual(
    filterAdminProducts(SAMPLE_PRODUCTS, {
      search: 'panela',
      categoryId: 'burgers',
      availability: 'SOLD_OUT',
    }).map((p) => p.id),
    ['chicharronera-bbq']
  );
});

test('parsePriceInput and formatCad validate CAD inline edits safely', () => {
  assert.deepEqual(parsePriceInput('18.5'), { valid: true, value: 18.5 });
  assert.deepEqual(parsePriceInput(' 19,756 '), { valid: true, value: 19.76 });
  assert.deepEqual(parsePriceInput('0'), { valid: true, value: 0 });

  assert.equal(parsePriceInput('').valid, false);
  assert.equal(parsePriceInput('-1').valid, false);
  assert.equal(parsePriceInput('abc').valid, false);
  assert.equal(parsePriceInput('12.3.4').valid, false);

  assert.equal(formatCad(16.5), '$16.50 CAD');
  assert.equal(formatCad(0), '$0.00 CAD');
  assert.equal(formatCad(Number.NaN), '$0.00 CAD');
});

test('/admin route, components, SSE wiring, and home link exist and match contracts', () => {
  const adminPagePath = path.join(ROOT_DIR, 'app', 'admin', 'page.tsx');
  const metricsGridPath = path.join(ROOT_DIR, 'app', 'admin', '_components', 'AdminMetricsGrid.tsx');
  const catalogPanelPath = path.join(ROOT_DIR, 'app', 'admin', '_components', 'AdminCatalogPanel.tsx');
  const homePagePath = path.join(ROOT_DIR, 'app', 'page.tsx');

  assert.ok(fs.existsSync(adminPagePath), 'app/admin/page.tsx must exist');
  assert.ok(fs.existsSync(metricsGridPath), 'AdminMetricsGrid.tsx must exist');
  assert.ok(fs.existsSync(catalogPanelPath), 'AdminCatalogPanel.tsx must exist');

  const adminPageSrc = fs.readFileSync(adminPagePath, 'utf8');
  const catalogPanelSrc = fs.readFileSync(catalogPanelPath, 'utf8');
  const homePageSrc = fs.readFileSync(homePagePath, 'utf8');

  // SSE subscription listens to all three operational events
  assert.match(adminPageSrc, /createRealtimeSubscription/);
  assert.match(adminPageSrc, /ORDER_CREATED/);
  assert.match(adminPageSrc, /ORDER_STATUS_CHANGED/);
  assert.match(adminPageSrc, /CATALOG_UPDATED/);
  assert.match(adminPageSrc, /\/api\/admin\/metrics/);
  assert.match(adminPageSrc, /\/api\/admin\/products/);

  // Catalog panel supports 86 toggle and inline price save via PATCH /api/admin/products/[id]
  assert.match(catalogPanelSrc, /AGOTADO \(86\)/);
  assert.match(catalogPanelSrc, /method:\s*'PATCH'/);
  assert.match(catalogPanelSrc, /\/api\/admin\/products\//);
  assert.match(catalogPanelSrc, /base_price/);
  assert.match(catalogPanelSrc, /is_available/);

  // Home page links to /admin
  assert.match(homePageSrc, /href="\/admin"/);
});
