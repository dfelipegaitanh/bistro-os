// ============================================================================
// app/api/admin/metrics/route.ts — Daily Operational KPIs (Timezone-Aware)
// Note: Prototype phase intentionally omits auth; add Admin PIN middleware here later.
// ============================================================================

import { NextResponse } from 'next/server';
import { getAdminDailyMetrics } from '@/lib/db/queries';
import { DEFAULT_TIMEZONE, getDayUtcRange } from '@/lib/utils/timeRange';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get('date') ?? undefined;
    const tzParam = searchParams.get('tz') || DEFAULT_TIMEZONE;

    let range;
    try {
      range = getDayUtcRange(dateParam, tzParam);
    } catch (validationErr: any) {
      return NextResponse.json(
        { success: false, error: validationErr?.message || 'Invalid date or timezone parameter' },
        { status: 400 }
      );
    }

    const metrics = await getAdminDailyMetrics(range.startUtc, range.endUtc);

    return NextResponse.json({
      success: true,
      date: range.date,
      tz: range.tz,
      range: {
        startUtc: range.startUtc,
        endUtc: range.endUtc,
      },
      metrics,
      ratings: metrics.ratings ?? null,
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/metrics:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error computing daily admin metrics' },
      { status: 500 }
    );
  }
}
