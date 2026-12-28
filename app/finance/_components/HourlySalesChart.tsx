'use client';

import React from 'react';
import type { FinanceReportDTO } from '@/lib/db/queries';

interface HourlySalesChartProps {
  hourly: FinanceReportDTO['hourly'];
  tz: string;
}

export function HourlySalesChart({ hourly, tz }: HourlySalesChartProps) {
  const maxRevenue = Math.max(1, ...hourly.map((h) => h.revenueCad));
  const peakHour = hourly.reduce(
    (best, curr) => (curr.revenueCad > best.revenueCad ? curr : best),
    hourly[0] ?? { hour: 0, ordersCount: 0, revenueCad: 0 }
  );

  return (
    <section className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">Curva Horaria de Ventas (00–23)</h2>
          <p className="text-xs text-neutral-400 font-mono">
            Zona horaria local: {tz}
          </p>
        </div>
        {peakHour.revenueCad > 0 && (
          <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200">
            Hora pico: {String(peakHour.hour).padStart(2, '0')}:00 (${peakHour.revenueCad.toFixed(2)} · {peakHour.ordersCount} órd.)
          </span>
        )}
      </div>

      <div className="flex items-end gap-1 h-44 pt-4 overflow-x-auto">
        {hourly.map((slot) => {
          const pct = Math.max(slot.revenueCad > 0 ? 6 : 2, (slot.revenueCad / maxRevenue) * 100);
          return (
            <div
              key={slot.hour}
              className="flex-1 min-w-[14px] flex flex-col items-center gap-1.5 h-full justify-end group"
              title={`${String(slot.hour).padStart(2, '0')}:00 — $${slot.revenueCad.toFixed(2)} CAD (${slot.ordersCount} órdenes)`}
            >
              <div className="w-full flex-1 flex items-end">
                <div
                  className={`w-full rounded-t transition-all ${
                    slot.revenueCad > 0
                      ? 'bg-gradient-to-t from-amber-600/80 to-amber-300 group-hover:from-emerald-600 group-hover:to-emerald-300'
                      : 'bg-white/[0.05]'
                  }`}
                  style={{ height: `${pct}%` }}
                />
              </div>
              <span className="text-[9px] font-mono text-neutral-500">
                {String(slot.hour).padStart(2, '0')}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
