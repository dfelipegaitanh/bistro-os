'use client';

import React from 'react';
import type { AdminDailyMetrics } from '@/lib/admin/metrics';
import { formatCad } from '@/lib/admin/catalog';

interface AdminMetricsGridProps {
  metrics: AdminDailyMetrics | null;
  loading: boolean;
  dateLabel: string;
  tz: string;
}

export function AdminMetricsGrid({
  metrics,
  loading,
  dateLabel,
  tz,
}: AdminMetricsGridProps) {
  if (loading && !metrics) {
    return (
      <section className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-32 rounded-2xl bg-[#131316] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  const safeMetrics: AdminDailyMetrics = metrics ?? {
    sales: { served_cad: 0, active_cad: 0, total_cad: 0, combo_discounts_cad: 0 },
    orders: { total: 0, non_cancelled: 0, active: 0, served: 0, cancelled: 0 },
    avg_ticket_cad: 0,
    avg_prep_minutes: null,
    top_products: [],
  };

  return (
    <section className="space-y-4" aria-label="KPIs operativos del día">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">
            Resumen Operativo del Día
          </h2>
          <p className="text-xs text-neutral-400 font-mono">
            Fecha local: {dateLabel} ({tz}) · actualización en vivo por SSE
          </p>
        </div>
        {loading && (
          <span className="text-[11px] font-mono text-amber-400 animate-pulse">
            Actualizando KPIs...
          </span>
        )}
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Ventas */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400">
              Ventas Totales
            </span>
            <span className="text-lg">💵</span>
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {formatCad(safeMetrics.sales.total_cad)}
          </div>
          <div className="flex items-center justify-between text-xs pt-2 border-t border-white/[0.06]">
            <span className="text-emerald-400 font-mono">
              Servidas: ${safeMetrics.sales.served_cad.toFixed(2)}
            </span>
            <span className="text-amber-400 font-mono">
              Activas: ${safeMetrics.sales.active_cad.toFixed(2)}
            </span>
          </div>
        </div>

        {/* Órdenes */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400">
              Órdenes Válidas
            </span>
            <span className="text-lg">🧾</span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-mono">
              {safeMetrics.orders.non_cancelled}
            </span>
            <span className="text-xs text-neutral-500 font-mono">
              de {safeMetrics.orders.total} totales
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] pt-2 border-t border-white/[0.06] font-mono">
            <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
              {safeMetrics.orders.active} activas
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              {safeMetrics.orders.served} servidas
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/20">
              {safeMetrics.orders.cancelled} canc.
            </span>
          </div>
        </div>

        {/* Ticket Promedio & Descuentos */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400">
              Ticket Promedio
            </span>
            <span className="text-lg">🏷️</span>
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {formatCad(safeMetrics.avg_ticket_cad)}
          </div>
          <div className="text-xs text-neutral-400 pt-2 border-t border-white/[0.06] flex items-center justify-between font-mono">
            <span>Desc. Combos</span>
            <span className="text-sky-300">
              -{formatCad(safeMetrics.sales.combo_discounts_cad)}
            </span>
          </div>
        </div>

        {/* Tiempo Promedio Despacho */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400">
              Despacho Promedio
            </span>
            <span className="text-lg">⏱️</span>
          </div>
          <div className="text-2xl font-bold text-white font-mono">
            {safeMetrics.avg_prep_minutes !== null
              ? `${safeMetrics.avg_prep_minutes.toFixed(1)} min`
              : '—'}
          </div>
          <div className="text-xs text-neutral-400 pt-2 border-t border-white/[0.06] font-mono">
            {safeMetrics.avg_prep_minutes !== null
              ? 'Medido desde creación hasta entrega (served_at)'
              : 'Sin órdenes entregadas en esta fecha'}
          </div>
        </div>
      </div>

      {/* Top 5 Platos Vendidos */}
      <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <span>🔥</span>
            <span>Top 5 Platos Vendidos</span>
          </h3>
          <span className="text-[11px] font-mono text-neutral-500">
            Excluye órdenes canceladas
          </span>
        </div>

        {safeMetrics.top_products.length === 0 ? (
          <p className="text-xs text-neutral-500 py-3">
            Todavía no hay platos vendidos en {dateLabel}. Los pedidos aparecerán aquí en tiempo real.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            {safeMetrics.top_products.map((item, idx) => (
              <div
                key={item.product_id}
                className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3.5 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    #{idx + 1}
                  </span>
                  <span className="text-xs font-mono font-semibold text-emerald-400">
                    {item.units_sold} uds
                  </span>
                </div>
                <p className="text-xs font-medium text-white line-clamp-2 leading-snug">
                  {item.product_name}
                </p>
                <div className="text-[11px] font-mono text-neutral-400 pt-1 border-t border-white/[0.05]">
                  {formatCad(item.revenue_cad)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
