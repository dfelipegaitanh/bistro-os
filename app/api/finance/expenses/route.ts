// ============================================================================
// app/api/finance/expenses/route.ts — List & Create Operational Expenses
// Note: Prototype phase intentionally omits auth; add Admin/Owner PIN later.
// ============================================================================

import { NextResponse } from 'next/server';
import { createExpense, listExpenses } from '@/lib/db/queries';
import { validateExpenseInput } from '@/lib/finance/analytics';
import { parseDateString } from '@/lib/utils/timeRange';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const fromParam = searchParams.get('from')?.trim() || undefined;
    const toParam = searchParams.get('to')?.trim() || undefined;

    try {
      if (fromParam) parseDateString(fromParam);
      if (toParam) parseDateString(toParam);
    } catch (dateErr: any) {
      return NextResponse.json(
        { success: false, error: dateErr?.message || 'Invalid date parameter' },
        { status: 400 }
      );
    }

    const { expenses, total } = await listExpenses(fromParam, toParam);
    return NextResponse.json({
      success: true,
      expenses,
      total,
    });
  } catch (err: any) {
    console.error('Error in GET /api/finance/expenses:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error listing expenses' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const validation = validateExpenseInput(body);
    if (!validation.valid || !validation.data) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid expense payload' },
        { status: 400 }
      );
    }

    const expense = await createExpense(validation.data);
    return NextResponse.json(
      {
        success: true,
        expense,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Error in POST /api/finance/expenses:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error creating expense' },
      { status: 500 }
    );
  }
}
