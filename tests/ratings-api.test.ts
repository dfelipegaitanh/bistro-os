import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RatingServiceError,
  checkRatingSubmissionEligibility,
  isValidRatingToken,
} from '../lib/ratings/ratings.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('isValidRatingToken validates UUID strings cleanly and rejects malformed tokens', () => {
  assert.equal(isValidRatingToken('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidRatingToken(' 550E8400-E29B-41D4-A716-446655440000 '), true);
  assert.equal(isValidRatingToken(''), false);
  assert.equal(isValidRatingToken('not-a-uuid'), false);
  assert.equal(isValidRatingToken('12345'), false);
  assert.equal(isValidRatingToken(null), false);
  assert.equal(isValidRatingToken(undefined), false);
});

test('checkRatingSubmissionEligibility maps every non-eligible state to exact HTTP status codes', () => {
  const notFound = checkRatingSubmissionEligibility(null);
  assert.ok(notFound instanceof RatingServiceError);
  assert.equal(notFound.code, 'NOT_FOUND');
  assert.equal(notFound.httpStatus, 404);

  for (const status of ['PENDING', 'IN_PREP', 'READY']) {
    const err = checkRatingSubmissionEligibility({ status, alreadyRated: false });
    assert.ok(err instanceof RatingServiceError);
    assert.equal(err.code, 'NOT_DELIVERED');
    assert.equal(err.httpStatus, 409);
  }

  const cancelled = checkRatingSubmissionEligibility({ status: 'CANCELLED', alreadyRated: false });
  assert.ok(cancelled instanceof RatingServiceError);
  assert.equal(cancelled.code, 'CANCELLED');
  assert.equal(cancelled.httpStatus, 409);

  const dup = checkRatingSubmissionEligibility({ status: 'SERVED', alreadyRated: true });
  assert.ok(dup instanceof RatingServiceError);
  assert.equal(dup.code, 'ALREADY_RATED');
  assert.equal(dup.httpStatus, 409);

  // Eligible!
  assert.equal(checkRatingSubmissionEligibility({ status: 'SERVED', alreadyRated: false }), null);
});

test('/api/rate/[token] and /rate/[token] UI satisfy atomic transaction, SSE, and 4-state contracts', () => {
  const routeSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'api', 'rate', '[token]', 'route.ts'),
    'utf8'
  );
  const queriesSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'queries.ts'), 'utf8');
  const pageSrc = fs.readFileSync(path.join(ROOT_DIR, 'app', 'rate', '[token]', 'page.tsx'), 'utf8');
  const formSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'app', 'rate', '[token]', '_components', 'RatingForm.tsx'),
    'utf8'
  );

  // Route emits RATING_SUBMITTED, returns 201 on POST, handles RatingServiceError codes
  assert.match(routeSrc, /getOrderForRating/);
  assert.match(routeSrc, /submitOrderRating/);
  assert.match(routeSrc, /validateRatingPayload/);
  assert.match(routeSrc, /type:\s*'RATING_SUBMITTED'/);
  assert.match(routeSrc, /status:\s*201/);
  assert.match(routeSrc, /RatingServiceError/);

  // Queries run atomic transaction, check ownership, and guard duplicate submit with ON CONFLICT
  assert.match(queriesSrc, /FOR UPDATE/);
  assert.match(queriesSrc, /ON CONFLICT \(order_id\) DO NOTHING/i);
  assert.match(queriesSrc, /INVALID_ITEM/);

  // UI covers all 4 states cleanly
  assert.match(pageSrc, /NOT_FOUND/);
  assert.match(pageSrc, /NOT_DELIVERED/);
  assert.match(pageSrc, /CANCELLED/);
  assert.match(pageSrc, /ALREADY_RATED/);
  assert.match(formSrc, /RATING_TAGS/);
  assert.match(formSrc, /MAX_RATING_COMMENT_LENGTH/);
});
