// ============================================================================
// app/api/finance/costs/[id]/route.ts — Update Product Unit Cost (No Retroactive Change)
// Note: Prototype phase intentionally omits auth; add Admin/Owner PIN later.
// ============================================================================

import { NextResponse } from 'next/server';
import { updateProductUnitCost } from '@/lib/db/queries';
import { validateUnitCostPatch } from '@/lib/finance/analytics';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    if (!id || !id.trim()) {
      return NextResponse.json(
        { success: false, error: 'Product ID is required' },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateUnitCostPatch(body);
    if (!validation.valid || !validation.data) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid unit_cost payload' },
        { status: 400 }
      );
    }

    const updated = await updateProductUnitCost(id.trim(), validation.data.unit_cost);
    if (!updated) {
      return NextResponse.json(
        { success: false, error: `Product not found: ${id}` },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      product: updated,
    });
  } catch (err: any) {
    console.error('Error in PATCH /api/finance/costs/[id]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error updating product unit cost' },
      { status: 500 }
    );
  }
}
