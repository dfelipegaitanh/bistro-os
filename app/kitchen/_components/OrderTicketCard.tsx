'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { OrderItemDetail, OrderSummary } from '@/types/domain';
import { groupOrderItemsForTicket } from '@/lib/kitchen/recipeDrawer';
import {
  KitchenStation,
  doesItemMatchStation,
  getStationForOrderItem,
  getStationMeta,
} from '@/lib/kitchen/stations';
import { TicketTimer } from './TicketTimer';

function ItemModifiersBadges({ item }: { item: OrderItemDetail }) {
  const without = item.modifiers?.without || [];
  const extras = item.modifiers?.extras || [];
  const notes = item.notes;

  if (without.length === 0 && extras.length === 0 && !notes) return null;

  return (
    <div className="mt-1 space-y-1 pl-6">
      {(without.length > 0 || extras.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {without.map((w) => (
            <span
              key={w}
              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/35 uppercase tracking-tight"
            >
              ✕ {w}
            </span>
          ))}
          {extras.map((extra) => (
            <span
              key={extra.id}
              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
            >
              + {extra.name}
            </span>
          ))}
        </div>
      )}
      {notes && (
        <p className="text-[11px] font-mono text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-0.5">
          Nota: {notes}
        </p>
      )}
    </div>
  );
}

export interface OrderTicketCardProps {
  order: OrderSummary;
  activeStation?: KitchenStation;
  actionLabel: string;
  actionColor: string;
  onAction: () => void;
  onCancel?: () => void;
  onInspectRecipe: (order: OrderSummary, item: OrderItemDetail) => void;
}

/** Single Kanban ticket card in /kitchen with clickable dish names, station emphasis, and 2-tap inline cancel. */
export const OrderTicketCard = React.memo(function OrderTicketCard({
  order,
  activeStation = 'all',
  actionLabel,
  actionColor,
  onAction,
  onCancel,
  onInspectRecipe,
}: OrderTicketCardProps) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const isFilteredByStation = activeStation !== 'all';

  useEffect(() => {
    if (!confirmingCancel) return;
    const timer = setTimeout(() => setConfirmingCancel(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmingCancel]);

  const { parents, childrenByParent } = useMemo(
    () => groupOrderItemsForTicket(order.items),
    [order.items]
  );

  return (
    <div className="bg-[#16161c] border border-white/[0.08] rounded-xl p-4 space-y-3 shadow-lg hover:border-white/[0.15] transition-all">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <span className="text-2xl font-black font-mono text-white tracking-tight">
            #{order.order_number}
          </span>
          {order.customer_name && (
            <span className="text-xs text-amber-300 block font-medium mt-0.5">
              {order.customer_name}
            </span>
          )}
        </div>
        <TicketTimer createdAt={order.created_at} />
      </div>

      {/* Items List */}
      <div className="space-y-2 py-2 border-y border-white/[0.06] text-xs">
        {parents.map((item) => {
          const comboChildren = childrenByParent.get(item.id) || [];
          const isComboParent = comboChildren.length > 0;
          const parentMatches = doesItemMatchStation(item, activeStation);
          const parentStation = getStationForOrderItem(item);
          const parentStationLabel = parentStation ? getStationMeta(parentStation).shortLabel : null;

          return (
            <div key={item.id} className="space-y-1">
              <div
                className={`rounded-lg transition-opacity ${
                  isFilteredByStation
                    ? parentMatches
                      ? 'bg-amber-500/[0.1] border border-amber-500/35 px-2 py-1.5'
                      : 'opacity-40 px-1 py-0.5'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectRecipe(order, item)}
                    title="Ver receta rápida sin salir de cocina"
                    className="text-left text-white hover:text-amber-300 font-medium flex items-start gap-1.5 group transition-colors"
                  >
                    <strong className="text-amber-400 font-mono flex-shrink-0">
                      {item.quantity}x
                    </strong>
                    <span className="group-hover:underline leading-snug">{item.product_name}</span>
                    <span
                      className="text-[11px] opacity-60 group-hover:opacity-100 flex-shrink-0"
                      aria-hidden="true"
                    >
                      📖
                    </span>
                  </button>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {isFilteredByStation && !parentMatches && parentStationLabel && (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-neutral-400">
                        {parentStationLabel}
                      </span>
                    )}
                    {isComboParent && (
                      <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Combo
                      </span>
                    )}
                  </div>
                </div>

                <ItemModifiersBadges item={item} />
              </div>

              {isComboParent && (
                <div className="pl-5 space-y-1 border-l border-amber-500/30 ml-2 mt-1">
                  {comboChildren.map((child) => {
                    const childMatches = doesItemMatchStation(child, activeStation);
                    const childStation = getStationForOrderItem(child);
                    const childStationLabel = childStation
                      ? getStationMeta(childStation).shortLabel
                      : null;

                    return (
                      <div
                        key={child.id}
                        className={`rounded-md transition-opacity ${
                          isFilteredByStation
                            ? childMatches
                              ? 'bg-amber-500/[0.12] border border-amber-500/40 px-2 py-1'
                              : 'opacity-40 px-1 py-0.5'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspectRecipe(order, child)}
                            title="Ver receta rápida de este acompañamiento/bebida"
                            className={`text-[11px] hover:text-amber-300 flex items-center gap-1 group transition-colors text-left ${
                              isFilteredByStation && childMatches
                                ? 'text-white font-semibold'
                                : 'text-neutral-300'
                            }`}
                          >
                            <span className="text-amber-400/70">↳</span>
                            <strong className="font-mono text-neutral-400">{child.quantity}x</strong>
                            <span className="group-hover:underline">{child.product_name}</span>
                            <span
                              className="text-[10px] opacity-50 group-hover:opacity-100"
                              aria-hidden="true"
                            >
                              📖
                            </span>
                          </button>
                          {isFilteredByStation && !childMatches && childStationLabel && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-neutral-400 flex-shrink-0">
                              {childStationLabel}
                            </span>
                          )}
                        </div>
                        <ItemModifiersBadges item={child} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Action Buttons + 2-tap Inline Cancel */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onAction}
          className={`w-full py-2.5 rounded-lg font-bold text-xs tracking-wide shadow-md transition-all active:scale-[0.98] ${actionColor}`}
        >
          {actionLabel} →
        </button>

        {onCancel && (
          confirmingCancel ? (
            <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-red-950/50 border border-red-500/45 text-[11px] font-mono">
              <span className="text-red-200 px-1 truncate">
                ¿Cancelar #{order.order_number}?
              </span>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingCancel(false);
                    onCancel();
                  }}
                  className="px-2.5 py-1 rounded bg-red-500 hover:bg-red-400 text-white font-bold transition-colors"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(false)}
                  className="px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-neutral-300 transition-colors"
                >
                  No
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingCancel(true)}
              className="w-full py-1.5 rounded-lg text-[11px] font-mono text-red-400/80 hover:text-red-300 hover:bg-red-500/10 border border-white/[0.05] hover:border-red-500/30 transition-all"
            >
              ✕ Cancelar orden
            </button>
          )
        )}
      </div>
    </div>
  );
});
