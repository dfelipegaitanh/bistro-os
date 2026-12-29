// ============================================================================
// app/api/finance/report/route.ts — Profitability & Accounting Report API
// Note: Prototype phase intentionally omits auth; add Admin/Owner PIN later.
// ============================================================================

import { NextResponse } from 'next/server';
import { getFinanceReport } from '@/lib/db/queries';
import { computePreviousPeriodRange } from '@/lib/finance/analytics';
import { DEFAULT_TIMEZONE, getPeriodUtcRange, getTodayDateString } from '@/lib/utils/timeRange';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const tzParam = searchParams.get('tz') || DEFAULT_TIMEZONE;
    const includeActive = searchParams.get('includeActive') === '1';
    const category = (searchParams.get('category') || 'ALL').trim() || 'ALL';

    let today: string;
    try {
      today = getTodayDateString(tzParam);
    } catch (tzErr: any) {
      return NextResponse.json(
        { success: false, error: tzErr?.message || 'Invalid timezone' },
        { status: 400 }
      );
    }

    const fromParam = searchParams.get('from') || today;
    const toParam = searchParams.get('to') || fromParam;

    let currentRange;
    let prevRange;
    try {
      currentRange = getPeriodUtcRange(fromParam, toParam, tzParam);
      prevRange = computePreviousPeriodRange(currentRange.from, currentRange.to, currentRange.tz);
    } catch (rangeErr: any) {
      return NextResponse.json(
        { success: false, error: rangeErr?.message || 'Invalid date range' },
        { status: 400 }
      );
    }

    const report = await getFinanceReport({
      from: currentRange.from,
      to: currentRange.to,
      tz: currentRange.tz,
      startUtc: currentRange.startUtc,
      endUtc: currentRange.endUtc,
      prevFrom: prevRange.from,
      prevTo: prevRange.to,
      prevStartUtc: prevRange.startUtc,
      prevEndUtc: prevRange.endUtc,
      includeActive,
      category,
    });

    return NextResponse.json({
      success: true,
      ...report,
    });
  } catch (err: any) {
    console.error('Error in GET /api/finance/report:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error computing finance report' },
      { status: 500 }
    );
  }
}
