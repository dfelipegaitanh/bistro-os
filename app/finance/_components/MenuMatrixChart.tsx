'use client';

import React from 'react';
import type { FinanceReportDTO } from '@/lib/db/queries';
import type { MenuMatrixClass } from '@/lib/finance/analytics';

interface MenuMatrixChartProps {
  report: FinanceReportDTO;
}

const QUADRANTS: Array<{
  key: Exclude<MenuMatrixClass, 'pending_cost'>;
  title: string;
  subtitle: string;
  borderClass: string;
  badgeClass: string;
}> = [
  {
    key: 'puzzle',
    title: 'Oportunidades (Puzzle)',
    subtitle: 'Bajo volumen · Alto margen',
    borderClass: 'border-amber-500/30 bg-amber-950/10',
    badgeClass: 'bg-amber-500/20 text-amber-200',
  },
  {
    key: 'star',
    title: 'Estrellas (Star)',
    subtitle: 'Alto volumen · Alto margen',
    borderClass: 'border-emerald-500/35 bg-emerald-950/15',
    badgeClass: 'bg-emerald-500/20 text-emerald-200',
  },
  {
    key: 'dog',
    title: 'Lastres (Dog)',
    subtitle: 'Bajo volumen · Bajo margen',
    borderClass: 'border-rose-500/30 bg-rose-950/15',
    badgeClass: 'bg-rose-500/20 text-rose-200',
  },
  {
    key: 'workhorse',
    title: 'Caballitos (Workhorse)',
    subtitle: 'Alto volumen · Bajo margen',
    borderClass: 'border-sky-500/30 bg-sky-950/10',
    badgeClass: 'bg-sky-500/20 text-sky-200',
  },
];

export function MenuMatrixChart({ report }: MenuMatrixChartProps) {
  const pendingItems = report.byProduct.filter((p) => p.bcg === 'pending_cost');

  return (
    <section className="space-y-4" aria-label="Matriz BCG de ingeniería de menú">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-white">
            Matriz de Ingeniería de Menú (BCG × ★)
          </h2>
          <p className="text-xs text-neutral-400 font-mono">
            Mediana volumen: {report.matrixMeta.medianVolume} uds · Mediana margen unitario: $
            {report.matrixMeta.medianUnitMarginCad.toFixed(2)} CAD
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {QUADRANTS.map((q) => {
          const items = report.byProduct.filter((p) => p.bcg === q.key);
          return (
            <div key={q.key} className={`rounded-2xl border p-4 space-y-3 ${q.borderClass}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{q.title}</h3>
                  <p className="text-[11px] font-mono text-neutral-400">{q.subtitle}</p>
                </div>
                <span className={`text-[11px] font-mono px-2 py-0.5 rounded-full ${q.badgeClass}`}>
                  {items.length}
                </span>
              </div>

              {items.length === 0 ? (
                <p className="text-xs text-neutral-500 py-2">
                  Sin platos clasificados en este cuadrante.
                </p>
              ) : (
                <ul className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {items.map((item) => (
                    <li
                      key={item.product_id}
                      className="rounded-xl bg-[#0c0c10]/80 border border-white/[0.06] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-white truncate">{item.product_name}</span>
                        <span className="font-mono text-neutral-300 shrink-0">
                          {item.units_with_cost}u · ${item.unit_margin_cad?.toFixed(2)}/u
                          {item.avg_rating !== null && item.rating_count >= 3
                            ? ` · ★${item.avg_rating.toFixed(1)}`
                            : ''}
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-400 leading-snug">{item.hint}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {pendingItems.length > 0 && (
        <div className="rounded-2xl bg-yellow-950/15 border border-yellow-500/30 p-4 space-y-2">
          <h3 className="text-xs font-semibold text-yellow-200 font-mono uppercase tracking-wider">
            Costo pendiente ({pendingItems.length} platos vendidos sin unit_cost_snapshot)
          </h3>
          <p className="text-xs text-neutral-400">
            Estos platos quedan fuera de la matriz BCG hasta cargar su costo real en la pestaña Costos.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {pendingItems.map((p) => (
              <span
                key={p.product_id}
                className="text-[11px] font-mono px-2 py-0.5 rounded bg-yellow-500/10 border border-yellow-500/25 text-yellow-200"
              >
                {p.product_name} ({p.units_total}u)
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
