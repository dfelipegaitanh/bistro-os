// ============================================================================
// app/api/finance/expenses/[id]/route.ts — Delete Expense Entry
// Note: Prototype phase intentionally omits auth; add Admin/Owner PIN later.
// ============================================================================

import { NextResponse } from 'next/server';
import { deleteExpense } from '@/lib/db/queries';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    if (!id || !id.trim()) {
      return NextResponse.json(
        { success: false, error: 'Expense ID is required' },
        { status: 400 }
      );
    }

    const deleted = await deleteExpense(id.trim());
    if (!deleted) {
      return NextResponse.json(
        { success: false, error: `Expense not found: ${id}` },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error in DELETE /api/finance/expenses/[id]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error deleting expense' },
      { status: 500 }
    );
  }
}
