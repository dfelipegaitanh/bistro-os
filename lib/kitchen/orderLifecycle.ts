import type { OrderStatus, OrderSummary } from '../../types/domain.ts';

export const UNDO_TOAST_DURATION_MS = 6000;

export const VALID_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['IN_PREP', 'CANCELLED'],
  IN_PREP: ['READY', 'PENDING', 'CANCELLED'],
  READY: ['SERVED', 'IN_PREP', 'CANCELLED'],
  SERVED: ['READY'],
  CANCELLED: [],
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: 'Pendiente',
  IN_PREP: 'En Preparación',
  READY: 'Listo',
  SERVED: 'Entregado',
  CANCELLED: 'Cancelado',
};

export function isActiveOrderStatus(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'IN_PREP' || status === 'READY';
}

export function isValidOrderTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return (VALID_ORDER_TRANSITIONS[from] || []).includes(to);
}

/** Only SERVED orders can be reopened; CANCELLED is strictly terminal. */
export function canReopenOrder(status: OrderStatus): boolean {
  return status === 'SERVED';
}

/** Returns true when a completed status transition can be safely reversed via Undo. */
export function canUndoTransition(oldStatus: OrderStatus, newStatus: OrderStatus): boolean {
  if (oldStatus === newStatus) return false;
  return isValidOrderTransition(newStatus, oldStatus);
}

export function parseHistoryLimit(rawLimit: string | null, defaultLimit = 30): number {
  if (!rawLimit) return defaultLimit;
  const parsed = Number(rawLimit);
  if (!Number.isFinite(parsed)) return defaultLimit;
  const truncated = Math.trunc(parsed);
  if (truncated < 1) return 1;
  if (truncated > 100) return 100;
  return truncated;
}

function sortByCreatedAtAsc(orders: OrderSummary[]): OrderSummary[] {
  return [...orders].sort((a, b) => {
    const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.order_number - b.order_number;
  });
}

/** Pure reducer for ORDER_CREATED SSE events on active boards (/kitchen and /board). */
export function applyOrderCreatedEvent(
  prev: OrderSummary[],
  newOrder: OrderSummary
): OrderSummary[] {
  if (!isActiveOrderStatus(newOrder.status)) {
    return prev;
  }
  if (prev.some((o) => o.id === newOrder.id)) {
    return prev;
  }
  return sortByCreatedAtAsc([...prev, newOrder]);
}

export interface OrderStatusChangedPayload {
  order_id: string;
  new_status: OrderStatus;
  updated_at?: string;
  order?: OrderSummary;
}

export interface OrderStatusReducerResult {
  orders: OrderSummary[];
  needsRefetch: boolean;
}

/**
 * Pure reducer for ORDER_STATUS_CHANGED SSE events.
 * - Removes orders moving to SERVED / CANCELLED.
 * - Updates active orders in place.
 * - Reinserts absent active orders (e.g. SERVED -> READY reopen/undo) using payload.order,
 *   or flags needsRefetch = true when payload.order is missing.
 */
export function applyOrderStatusChangedEvent(
  prev: OrderSummary[],
  payload: OrderStatusChangedPayload
): OrderStatusReducerResult {
  const { order_id, new_status, updated_at, order } = payload;

  if (!isActiveOrderStatus(new_status)) {
    return {
      orders: prev.filter((o) => o.id !== order_id),
      needsRefetch: false,
    };
  }

  const exists = prev.some((o) => o.id === order_id);
  if (exists) {
    return {
      orders: prev.map((o) => {
        if (o.id !== order_id) return o;
        if (order) return { ...order, status: new_status };
        return {
          ...o,
          status: new_status,
          updated_at: updated_at ?? o.updated_at,
        };
      }),
      needsRefetch: false,
    };
  }

  if (order) {
    return {
      orders: sortByCreatedAtAsc([...prev, { ...order, status: new_status }]),
      needsRefetch: false,
    };
  }

  return {
    orders: prev,
    needsRefetch: true,
  };
}
