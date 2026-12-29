// ============================================================================
// app/api/admin/products/[id]/route.ts — Admin 86/Availability & Price Updates
// Note: Prototype phase intentionally omits auth; add Admin PIN middleware here later.
// ============================================================================

import { NextResponse } from 'next/server';
import { updateProductAdmin } from '@/lib/db/queries';
import { validateAdminProductPatch } from '@/lib/admin/metrics';
import { eventHub } from '@/lib/events/eventHub';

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
    const validation = validateAdminProductPatch(body);
    if (!validation.valid || !validation.patch) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid product update payload' },
        { status: 400 }
      );
    }

    const updated = await updateProductAdmin(id.trim(), validation.patch);
    if (!updated) {
      return NextResponse.json(
        { success: false, error: `Product not found: ${id}` },
        { status: 404 }
      );
    }

    eventHub.broadcast({
      type: 'CATALOG_UPDATED',
      payload: {
        timestamp: Date.now(),
        reason: 'admin_product_update',
      },
    });

    return NextResponse.json({
      success: true,
      product: updated,
    });
  } catch (err: any) {
    console.error('Error in PATCH /api/admin/products/[id]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error updating product' },
      { status: 500 }
    );
  }
}
