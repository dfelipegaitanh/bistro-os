import type { OrderStatus, OrderSummary } from '../../types/domain.ts';

export const READY_HIGHLIGHT_MS = 8000;

export type ActiveBoardStatus = 'PENDING' | 'IN_PREP' | 'READY';

export interface PublicBoardTicket {
  id: string;
  order_number: number;
  customer_name: string | null;
  status: ActiveBoardStatus;
  created_at: string;
  updated_at: string;
}

export interface BoardPartitions {
  preparing: PublicBoardTicket[];
  ready: PublicBoardTicket[];
}

function isActiveBoardStatus(status: OrderStatus): status is ActiveBoardStatus {
  return status === 'PENDING' || status === 'IN_PREP' || status === 'READY';
}

/**
 * Projects an order into a strictly public TV board ticket.
 * Never exposes prices, discounts, idempotency_key, items, or rating_token.
 */
export function toPublicBoardTicket(order: OrderSummary): PublicBoardTicket | null {
  if (!isActiveBoardStatus(order.status)) {
    return null;
  }

  return {
    id: order.id,
    order_number: order.order_number,
    customer_name: order.customer_name ?? null,
    status: order.status,
    created_at: order.created_at,
    updated_at: order.updated_at,
  };
}

/**
 * Partitions orders into two public board columns:
 * - preparing: PENDING & IN_PREP ordered oldest first (created_at ASC)
 * - ready: READY ordered most recently ready first (updated_at DESC)
 */
export function partitionBoardOrders(orders: OrderSummary[]): BoardPartitions {
  const preparing: PublicBoardTicket[] = [];
  const ready: PublicBoardTicket[] = [];

  for (const order of orders) {
    const ticket = toPublicBoardTicket(order);
    if (!ticket) continue;

    if (ticket.status === 'READY') {
      ready.push(ticket);
    } else {
      preparing.push(ticket);
    }
  }

  preparing.sort((a, b) => {
    const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.order_number - b.order_number;
  });

  ready.sort((a, b) => {
    const timeDiff = new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.order_number - a.order_number;
  });

  return { preparing, ready };
}

/**
 * Detects whether an ORDER_STATUS_CHANGED event represents a fresh transition into READY
 * (triggering the 8-second visual highlight and optional soft chime on /board).
 */
export function didTransitionToReady(
  prevOrders: OrderSummary[],
  event: {
    order_id: string;
    old_status?: OrderStatus;
    new_status: OrderStatus;
  }
): boolean {
  if (event.new_status !== 'READY') return false;
  if (event.old_status === 'READY') return false;

  const existing = prevOrders.find((o) => o.id === event.order_id);
  if (existing && existing.status === 'READY') return false;

  return true;
}
