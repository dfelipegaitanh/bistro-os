import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_TIMEZONE,
  getDayUtcRange,
  getPeriodUtcRange,
  getTodayDateString,
  isTimestampInUtcRange,
  shouldRunCatalogSeed,
} from '../lib/utils/timeRange.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

test('getDayUtcRange computes exact America/Bogota [startUtc, endUtc) capturing 7 PM–11:59 PM COT evening sales', () => {
  assert.equal(DEFAULT_TIMEZONE, 'America/Bogota');

  const range = getDayUtcRange('2026-12-27');
  assert.equal(range.date, '2026-12-27');
  assert.equal(range.tz, 'America/Bogota');
  // 2026-12-27 00:00:00 COT (UTC-5) === 2026-12-27T05:00:00.000Z
  assert.equal(range.startUtc, '2026-12-27T05:00:00.000Z');
  // 2026-12-28 00:00:00 COT (UTC-5) === 2026-12-28T05:00:00.000Z
  assert.equal(range.endUtc, '2026-12-28T05:00:00.000Z');

  // 7:00 PM COT (next calendar day in UTC!) MUST be included in 2026-12-27
  assert.equal(isTimestampInUtcRange('2026-12-28T00:00:00.000Z', range), true);
  // 9:30 PM COT
  assert.equal(isTimestampInUtcRange('2026-12-28T02:30:00.000Z', range), true);
  // 11:59:59.999 PM COT
  assert.equal(isTimestampInUtcRange('2026-12-28T04:59:59.999Z', range), true);
  // 12:00:00 AM COT on 2026-12-27 (exact lower boundary -> inclusive)
  assert.equal(isTimestampInUtcRange('2026-12-27T05:00:00.000Z', range), true);

  // 11:59:59.999 PM COT on 2026-12-26 (1ms before start -> excluded)
  assert.equal(isTimestampInUtcRange('2026-12-27T04:59:59.999Z', range), false);
  // 12:00:00 AM COT on 2026-12-28 (exact upper boundary -> half-open, excluded)
  assert.equal(isTimestampInUtcRange('2026-12-28T05:00:00.000Z', range), false);
});

test('getDayUtcRange handles UTC, positive offsets, DST transitions, and leap years accurately', () => {
  const utcRange = getDayUtcRange('2026-12-27', 'UTC');
  assert.equal(utcRange.startUtc, '2026-12-27T00:00:00.000Z');
  assert.equal(utcRange.endUtc, '2026-12-28T00:00:00.000Z');

  // Positive offset: Asia/Tokyo (UTC+9)
  const tokyoRange = getDayUtcRange('2026-12-27', 'Asia/Tokyo');
  assert.equal(tokyoRange.startUtc, '2026-12-26T15:00:00.000Z');
  assert.equal(tokyoRange.endUtc, '2026-12-27T15:00:00.000Z');

  // DST spring-forward in America/Toronto: 2026-03-08 is a 23-hour day (UTC-5 -> UTC-4)
  const dstSpring = getDayUtcRange('2026-03-08', 'America/Toronto');
  assert.equal(dstSpring.startUtc, '2026-03-08T05:00:00.000Z');
  assert.equal(dstSpring.endUtc, '2026-03-09T04:00:00.000Z');
  assert.equal(
    (Date.parse(dstSpring.endUtc) - Date.parse(dstSpring.startUtc)) / 3_600_000,
    23
  );

  // Leap year Feb 29 valid
  const leap = getDayUtcRange('2028-02-29', 'America/Bogota');
  assert.equal(leap.startUtc, '2028-02-29T05:00:00.000Z');
  assert.equal(leap.endUtc, '2028-03-01T05:00:00.000Z');

  // Today helper respects America/Bogota evening rollover vs UTC
  const lateNightBogota = new Date('2026-12-28T03:00:00.000Z'); // 10:00 PM COT on Dec 27
  assert.equal(getTodayDateString('America/Bogota', lateNightBogota), '2026-12-27');
  assert.equal(getTodayDateString('UTC', lateNightBogota), '2026-12-28');
});

test('getPeriodUtcRange computes multi-day inclusive calendar periods and rejects reversed ranges', () => {
  const week = getPeriodUtcRange('2026-12-21', '2026-12-27', 'America/Bogota');
  assert.equal(week.from, '2026-12-21');
  assert.equal(week.to, '2026-12-27');
  assert.equal(week.tz, 'America/Bogota');
  assert.equal(week.dayCount, 7);
  assert.equal(week.startUtc, '2026-12-21T05:00:00.000Z');
  assert.equal(week.endUtc, '2026-12-28T05:00:00.000Z');

  // Single-day period matches getDayUtcRange
  const single = getPeriodUtcRange('2026-12-27', '2026-12-27');
  const day = getDayUtcRange('2026-12-27');
  assert.equal(single.dayCount, 1);
  assert.equal(single.startUtc, day.startUtc);
  assert.equal(single.endUtc, day.endUtc);

  // Cross-year period
  const crossYear = getPeriodUtcRange('2026-12-30', '2027-01-02', 'America/Bogota');
  assert.equal(crossYear.dayCount, 4);
  assert.equal(crossYear.startUtc, '2026-12-30T05:00:00.000Z');
  assert.equal(crossYear.endUtc, '2027-01-03T05:00:00.000Z');

  // Reversed range throws
  assert.throws(
    () => getPeriodUtcRange('2026-12-28', '2026-12-27'),
    /cannot be after/i
  );
});

test('getDayUtcRange and getPeriodUtcRange reject invalid dates and invalid timezones', () => {
  assert.throws(() => getDayUtcRange('2026-02-30'), /Invalid calendar date/i);
  assert.throws(() => getDayUtcRange('2026-02-29'), /Invalid calendar date/i); // non-leap year
  assert.throws(() => getDayUtcRange('2026-13-01'), /Invalid calendar date/i);
  assert.throws(() => getDayUtcRange('2026-04-31'), /Invalid calendar date/i);
  assert.throws(() => getDayUtcRange('27-12-2026'), /Invalid date format/i);
  assert.throws(() => getDayUtcRange('not-a-date'), /Invalid date format/i);

  assert.throws(() => getDayUtcRange('2026-12-27', 'Mars/Olympus'), /Invalid timezone/i);
  assert.throws(() => getDayUtcRange('2026-12-27', ''), /non-empty IANA timezone/i);
  assert.throws(() => getPeriodUtcRange('2026-12-01', '2026-12-05', 'Invalid/Zone'), /Invalid timezone/i);
});

test('shouldRunCatalogSeed guards startup seeding against overwriting /admin edits', () => {
  // Missing or empty meta row -> must run seed
  assert.equal(shouldRunCatalogSeed(null, 6), true);
  assert.equal(shouldRunCatalogSeed(undefined, 6), true);
  assert.equal(shouldRunCatalogSeed('', 6), true);
  assert.equal(shouldRunCatalogSeed('   ', 6), true);
  assert.equal(shouldRunCatalogSeed('corrupt', 6), true);

  // Older version -> must run seed to migrate
  assert.equal(shouldRunCatalogSeed('5', 6), true);
  assert.equal(shouldRunCatalogSeed(5, 6), true);
  assert.equal(shouldRunCatalogSeed('0', 6), true);

  // Equal or newer version -> MUST skip seed so /admin edits survive restart
  assert.equal(shouldRunCatalogSeed('6', 6), false);
  assert.equal(shouldRunCatalogSeed(6, 6), false);
  assert.equal(shouldRunCatalogSeed('7', 6), false);
  assert.equal(shouldRunCatalogSeed(7, 6), false);
});

test('v6 migration contracts exist in schema.sql, lib/db/index.ts, lib/db/queries.ts, and scripts/seed.ts', () => {
  const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'schema.sql'), 'utf8');
  const dbIndexSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'index.ts'), 'utf8');
  const queriesSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib', 'db', 'queries.ts'), 'utf8');
  const seedScriptSrc = fs.readFileSync(path.join(ROOT_DIR, 'scripts', 'seed.ts'), 'utf8');

  // schema.sql has _schema_meta and orders.served_at
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS _schema_meta/i);
  assert.match(schemaSql, /\bserved_at\s+TIMESTAMPTZ\b/i);

  // lib/db/index.ts is at least v6, creates _schema_meta + served_at, and uses shouldRunCatalogSeed + UPSERT
  const versionMatch = dbIndexSrc.match(/CURRENT_SCHEMA_VERSION\s*=\s*(\d+)/);
  assert.ok(versionMatch && Number(versionMatch[1]) >= 6, 'CURRENT_SCHEMA_VERSION must be >= 6');
  assert.match(dbIndexSrc, /CREATE TABLE IF NOT EXISTS _schema_meta/i);
  assert.match(dbIndexSrc, /ALTER TABLE orders ADD COLUMN IF NOT EXISTS served_at TIMESTAMPTZ/i);
  assert.match(dbIndexSrc, /shouldRunCatalogSeed\(/);
  assert.match(dbIndexSrc, /INSERT INTO _schema_meta[\s\S]*ON CONFLICT \(key\) DO UPDATE/i);

  // lib/db/queries.ts preserves first served_at via COALESCE(served_at, NOW()) on SERVED
  assert.match(queriesSrc, /served_at\s*=\s*COALESCE\(served_at,\s*NOW\(\)\)/i);

  // scripts/seed.ts documents manual full reset behavior
  assert.match(seedScriptSrc, /reset manual/i);
});
