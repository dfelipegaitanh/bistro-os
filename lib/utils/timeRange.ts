// ============================================================================
// lib/utils/timeRange.ts — Timezone-Aware UTC Range & Schema Migration Helpers
// ============================================================================

export const DEFAULT_TIMEZONE = 'America/Bogota';

const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface UtcDayRange {
  date: string;
  tz: string;
  startUtc: string;
  endUtc: string;
}

export interface UtcPeriodRange {
  from: string;
  to: string;
  tz: string;
  startUtc: string;
  endUtc: string;
  dayCount: number;
}

interface ParsedDateParts {
  year: number;
  month: number;
  day: number;
}

/**
 * Validates an IANA timezone identifier via Intl.DateTimeFormat.
 */
export function assertValidTimezone(tz: string): string {
  if (typeof tz !== 'string' || tz.trim().length === 0) {
    throw new Error('Timezone must be a non-empty IANA timezone string');
  }
  const normalized = tz.trim();
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: normalized });
  } catch {
    throw new Error(`Invalid timezone: ${normalized}`);
  }
  return normalized;
}

/**
 * Parses and validates a strict YYYY-MM-DD calendar date (rejects e.g. 2026-02-30).
 */
export function parseDateString(dateStr: string): ParsedDateParts {
  if (typeof dateStr !== 'string') {
    throw new Error('Date must be a YYYY-MM-DD string');
  }
  const trimmed = dateStr.trim();
  const match = DATE_REGEX.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid date format "${dateStr}". Expected YYYY-MM-DD`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }

  // Verify calendar validity via UTC Date round-trip
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }

  return { year, month, day };
}

function addCalendarDays(parts: ParsedDateParts, deltaDays: number): ParsedDateParts {
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
}

function formatDateParts(parts: ParsedDateParts): string {
  const y = String(parts.year).padStart(4, '0');
  const m = String(parts.month).padStart(2, '0');
  const d = String(parts.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the timezone offset in milliseconds (local - UTC) at a given UTC instant.
 */
function getTimeZoneOffsetMs(utcDate: Date, tz: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(utcDate);
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value);
    }
  }

  const hour = values.hour === 24 ? 0 : values.hour;
  const localAsUtcMs = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    hour,
    values.minute,
    values.second
  );
  const flooredUtcMs = Math.floor(utcDate.getTime() / 1000) * 1000;
  return localAsUtcMs - flooredUtcMs;
}

/**
 * Converts local midnight (00:00:00.000) of YYYY-MM-DD in `tz` into a UTC Date.
 * Uses two-pass offset resolution so DST boundary dates resolve accurately.
 */
function zonedMidnightToUtc(parts: ParsedDateParts, tz: string): Date {
  const naiveUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(naiveUtcMs), tz);
  const guess1Ms = naiveUtcMs - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(guess1Ms), tz);
  return new Date(naiveUtcMs - offset2);
}

/**
 * Returns the current YYYY-MM-DD calendar date in the given timezone.
 */
export function getTodayDateString(
  tz: string = DEFAULT_TIMEZONE,
  now: Date = new Date()
): string {
  const validTz = assertValidTimezone(tz);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: validTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = part.value;
    }
  }
  return `${values.year}-${values.month}-${values.day}`;
}

/**
 * Computes the half-open UTC range [startUtc, endUtc) covering a single local calendar day
 * in `tz` (default: America/Bogota). Avoids UTC midnight cutoff bugs (e.g. 7 PM–11:59 PM COT).
 */
export function getDayUtcRange(
  dateStr?: string,
  tz: string = DEFAULT_TIMEZONE
): UtcDayRange {
  const validTz = assertValidTimezone(tz);
  const resolvedDate =
    dateStr !== undefined && dateStr.trim() !== ''
      ? dateStr.trim()
      : getTodayDateString(validTz);

  const startParts = parseDateString(resolvedDate);
  const nextDayParts = addCalendarDays(startParts, 1);

  const startUtc = zonedMidnightToUtc(startParts, validTz).toISOString();
  const endUtc = zonedMidnightToUtc(nextDayParts, validTz).toISOString();

  return {
    date: formatDateParts(startParts),
    tz: validTz,
    startUtc,
    endUtc,
  };
}

/**
 * Computes the half-open UTC range [startUtc, endUtc) covering an inclusive calendar period
 * [fromStr, toStr] in `tz` (default: America/Bogota).
 */
export function getPeriodUtcRange(
  fromStr: string,
  toStr: string,
  tz: string = DEFAULT_TIMEZONE
): UtcPeriodRange {
  const validTz = assertValidTimezone(tz);
  const fromParts = parseDateString(fromStr);
  const toParts = parseDateString(toStr);

  const fromUtcDayMs = Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day);
  const toUtcDayMs = Date.UTC(toParts.year, toParts.month - 1, toParts.day);

  if (fromUtcDayMs > toUtcDayMs) {
    throw new Error(`Start date "${fromStr}" cannot be after end date "${toStr}"`);
  }

  const dayCount = Math.round((toUtcDayMs - fromUtcDayMs) / 86_400_000) + 1;
  const endParts = addCalendarDays(toParts, 1);

  return {
    from: formatDateParts(fromParts),
    to: formatDateParts(toParts),
    tz: validTz,
    startUtc: zonedMidnightToUtc(fromParts, validTz).toISOString(),
    endUtc: zonedMidnightToUtc(endParts, validTz).toISOString(),
    dayCount,
  };
}

/**
 * Checks whether an ISO timestamp or Date falls inside a half-open [startUtc, endUtc) range.
 */
export function isTimestampInUtcRange(
  timestamp: string | Date,
  range: Pick<UtcDayRange, 'startUtc' | 'endUtc'>
): boolean {
  const tsMs = timestamp instanceof Date ? timestamp.getTime() : Date.parse(timestamp);
  const startMs = Date.parse(range.startUtc);
  const endMs = Date.parse(range.endUtc);
  if (!Number.isFinite(tsMs) || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return false;
  }
  return tsMs >= startMs && tsMs < endMs;
}

/**
 * Determines whether startup initialization should run catalog seeding (seed.sql).
 * Returns true only when `_schema_meta.schema_version` is missing/corrupt or older than
 * `currentVersion`, preventing cold restarts from overwriting `/admin` price or 86 edits.
 */
export function shouldRunCatalogSeed(
  storedVersion: string | number | null | undefined,
  currentVersion: number
): boolean {
  if (!Number.isFinite(currentVersion)) {
    return false;
  }
  if (storedVersion === null || storedVersion === undefined) {
    return true;
  }
  if (typeof storedVersion === 'string' && storedVersion.trim() === '') {
    return true;
  }
  const parsed = Number(storedVersion);
  if (!Number.isFinite(parsed)) {
    return true;
  }
  return parsed < currentVersion;
}
