import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MIN_RATING_VOTES, shouldShowRatingBadge } from '../lib/ratings/ratings.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('kiosk star badge and top-rated filter respect MIN_RATING_VOTES = 3', () => {
  assert.equal(MIN_RATING_VOTES, 3);
  const products = [
    { id: 'a', avg_rating: 5.0, rating_count: 2 },
    { id: 'b', avg_rating: 4.8, rating_count: 3 },
    { id: 'c', avg_rating: 4.9, rating_count: 5 },
    { id: 'd', avg_rating: null, rating_count: 0 },
  ];

  const topRated = products
    .filter((p) => shouldShowRatingBadge(p.avg_rating, p.rating_count))
    .sort((x, y) => Number(y.avg_rating ?? 0) - Number(x.avg_rating ?? 0));

  assert.deepEqual(
    topRated.map((p) => p.id),
    ['c', 'b']
  );
});

test('/kiosk, /kitchen history, and /admin ratings integrations satisfy Bloque 7 contracts', () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'kiosk', '_components', 'OrderConfirmedModal.tsx'),
    'utf8'
  );
  const productCardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'kiosk', '_components', 'ProductCard.tsx'),
    'utf8'
  );
  const kioskSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'kiosk', 'page.tsx'),
    'utf8'
  );
  const historySrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'kitchen', '_components', 'OrderHistoryDrawer.tsx'),
    'utf8'
  );
  const adminSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'admin', 'page.tsx'),
    'utf8'
  );
  const adminRatingsSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'admin', '_components', 'AdminRatingsPanel.tsx'),
    'utf8'
  );
  const boardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'board', 'page.tsx'),
    'utf8'
  );

  // OrderConfirmedModal exposes /rate/[token] link + copy button
  assert.match(modalSrc, /\/rate\/\$\{order\.rating_token\}/);
  assert.match(modalSrc, /Copiar link/);

  // ProductCard shows star badge guarded by shouldShowRatingBadge
  assert.match(productCardSrc, /shouldShowRatingBadge/);
  assert.match(productCardSrc, /product\.rating_count/);

  // Kiosk has "Mejor calificados" filter and listens to RATING_SUBMITTED SSE
  assert.match(kioskSrc, /Mejor calificados/);
  assert.match(kioskSrc, /RATING_SUBMITTED/);

  // Kitchen History drawer exposes copy survey link and "Calificado" badge
  assert.match(historySrc, /Link encuesta/);
  assert.match(historySrc, /✓ Calificado/);
  assert.match(historySrc, /\/rate\/\$\{order\.rating_token\}/);

  // Admin wires AdminRatingsPanel and subscribes to RATING_SUBMITTED
  assert.match(adminSrc, /AdminRatingsPanel/);
  assert.match(adminSrc, /RATING_SUBMITTED/);
  assert.match(adminRatingsSrc, /Top 5 Mejor Calificados/);
  assert.match(adminRatingsSrc, /Alertas de Receta/);
  assert.match(adminRatingsSrc, /Comentarios y Etiquetas Recientes/);

  // /board MUST NEVER leak rating_token
  assert.doesNotMatch(boardSrc, /rating_token/);
});
