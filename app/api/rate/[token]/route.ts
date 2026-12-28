// ============================================================================
// app/api/rate/[token]/route.ts — Post-Delivery Survey Endpoints (GET & POST)
// ============================================================================

import { NextResponse } from 'next/server';
import { getOrderForRating, submitOrderRating } from '@/lib/db/queries';
import { RatingServiceError, validateRatingPayload } from '@/lib/ratings/ratings';
import { eventHub } from '@/lib/events/eventHub';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  props: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await props.params;
    const order = await getOrderForRating(token);

    if (!order) {
      return NextResponse.json(
        { success: false, error: 'Enlace de calificación no encontrado' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      status: order.status,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      alreadyRated: order.alreadyRated,
      items: order.items,
    });
  } catch (err: any) {
    console.error('Error in GET /api/rate/[token]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error cargando encuesta' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  props: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await props.params;
    const body = await request.json().catch(() => null);
    const validation = validateRatingPayload(body);

    if (!validation.valid || !validation.data) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Calificación inválida' },
        { status: 400 }
      );
    }

    const result = await submitOrderRating(token, validation.data);

    eventHub.broadcast({
      type: 'RATING_SUBMITTED',
      payload: {
        order_id: result.orderId,
        order_number: result.orderNumber,
        stars: result.stars,
        submitted_at: result.submittedAt,
      },
    });

    return NextResponse.json(
      {
        success: true,
        alreadyRated: true,
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (err instanceof RatingServiceError) {
      return NextResponse.json(
        { success: false, error: err.message, code: err.code },
        { status: err.httpStatus }
      );
    }
    console.error('Error in POST /api/rate/[token]:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Error guardando calificación' },
      { status: 500 }
    );
  }
}
