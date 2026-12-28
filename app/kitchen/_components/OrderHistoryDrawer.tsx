'use client';

import React, { useEffect, useState } from 'react';
import { OrderSummary } from '@/types/domain';
import { canReopenOrder } from '@/lib/kitchen/orderLifecycle';

export interface OrderHistoryDrawerProps {
  isOpen: boolean;
  orders: OrderSummary[];
  loading: boolean;
  error: string | null;
  reopeningOrderId: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onReopen: (order: OrderSummary) => void;
}

function formatClockTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/**
 * Slide-over history drawer showing recent SERVED and CANCELLED orders.
 * Allows reopening SERVED orders back to READY; CANCELLED orders remain terminal.
 */
export function OrderHistoryDrawer({
  isOpen,
  orders,
  loading,
  error,
  reopeningOrderId,
  onClose,
  onRefresh,
  onReopen,
}: OrderHistoryDrawerProps) {
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);

  const handleCopySurveyLink = async (order: OrderSummary) => {
    if (!order.rating_token) return;
    const path = `/rate/${order.rating_token}`;
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedOrderId(order.id);
      setTimeout(() => {
        setCopiedOrderId((prev) => (prev === order.id ? null : prev));
      }, 2000);
    } catch {
      setCopiedOrderId(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-12">
        <div className="w-screen max-w-md sm:max-w-lg bg-[#0e0e12] border-l border-white/10 shadow-2xl flex flex-col">
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/[0.08] bg-[#131318] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>📜 Historial de Cocina</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-neutral-300">
                  {orders.length}
                </span>
              </h2>
              <p className="text-[11px] text-neutral-400">
                Órdenes entregadas y canceladas recientes (reabrir disponible solo en Entregadas)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="text-[11px] font-mono text-neutral-300 hover:text-amber-300 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] transition-colors disabled:opacity-50"
              >
                ↻ Actualizar
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar historial"
                className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-300 hover:text-white flex items-center justify-center font-bold text-sm transition-colors"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            {loading && orders.length === 0 && (
              <div className="py-12 text-center text-xs font-mono text-neutral-400">
                Cargando historial de órdenes...
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-red-200 text-xs font-mono">
                ⚠️ {error}
              </div>
            )}

            {!loading && !error && orders.length === 0 && (
              <div className="py-12 text-center text-xs font-mono text-neutral-500">
                Todavía no hay órdenes entregadas ni canceladas.
              </div>
            )}

            {orders.map((order) => {
              const isServed = order.status === 'SERVED';
              const reopenable = canReopenOrder(order.status);
              const isReopening = reopeningOrderId === order.id;

              return (
                <div
                  key={order.id}
                  className="bg-[#15151b] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-lg font-black font-mono text-white">
                          #{order.order_number}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                            isServed
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-red-500/15 text-red-300 border-red-500/30'
                          }`}
                        >
                          {isServed ? '✓ Entregada' : '✕ Cancelada'}
                        </span>
                      </div>
                      <div className="text-xs text-neutral-400 mt-0.5 flex items-center gap-2">
                        <span className="text-amber-300/90 font-medium">
                          {order.customer_name || 'Sin nombre'}
                        </span>
                        <span>•</span>
                        <span className="font-mono text-[11px]">
                          {formatClockTime(order.updated_at)}
                        </span>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-sm font-mono font-bold text-white">
                        ${order.total_amount.toFixed(2)}
                      </span>
                      <span className="text-[10px] font-mono text-neutral-400 block">CAD</span>
                    </div>
                  </div>

                  {/* Compact items summary */}
                  <ul className="text-[11px] text-neutral-300 space-y-0.5 border-t border-white/[0.05] pt-2">
                    {order.items
                      .filter((i) => !i.combo_parent_id)
                      .map((item) => (
                        <li key={item.id} className="truncate">
                          <span className="font-mono text-amber-400 mr-1">{item.quantity}x</span>
                          {item.product_name}
                        </li>
                      ))}
                  </ul>

                  {/* Survey + Reopen Actions (strictly SERVED only; CANCELLED is terminal) */}
                  <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isServed && order.is_rated && (
                        <span className="text-[10px] font-mono px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          ✓ Calificado
                        </span>
                      )}
                      {isServed && !order.is_rated && order.rating_token && (
                        <button
                          type="button"
                          onClick={() => handleCopySurveyLink(order)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-200 font-mono font-bold text-[10px] transition-colors cursor-pointer"
                        >
                          {copiedOrderId === order.id ? '✓ Link copiado' : '🔗 Link encuesta'}
                        </button>
                      )}
                    </div>

                    {reopenable ? (
                      <button
                        type="button"
                        disabled={isReopening}
                        onClick={() => onReopen(order)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-mono font-bold text-[11px] transition-colors disabled:opacity-50"
                      >
                        {isReopening ? 'Reabriendo...' : '↩ Reabrir a Listo'}
                      </button>
                    ) : (
                      <span className="text-[10px] font-mono text-neutral-500">
                        Cancelación definitiva
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
