// ============================================================================
// app/api/admin/products/route.ts — Admin Full Catalog Listing (incl. 86/Sold-Out)
// Note: Prototype phase intentionally omits auth; add Admin PIN middleware here later.
// ============================================================================

import { NextResponse } from 'next/server';
import { getAllProductsForAdmin } from '@/lib/db/queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { categories, products } = await getAllProductsForAdmin();
    return NextResponse.json({
      success: true,
      categories,
      products,
    });
  } catch (err: any) {
    console.error('Error in GET /api/admin/products:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error fetching admin catalog' },
      { status: 500 }
    );
  }
}
