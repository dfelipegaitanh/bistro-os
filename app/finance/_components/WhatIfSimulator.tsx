'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import type { FinanceReportDTO } from '@/lib/db/queries';
import { simulateWhatIf, type MenuMatrixClass } from '@/lib/finance/analytics';

interface WhatIfSimulatorProps {
  report: FinanceReportDTO;
}

const TARGET_OPTIONS: Array<{ key: MenuMatrixClass | 'all'; label: string }> = [
  { key: 'all', label: 'Todos los costeados' },
  { key: 'workhorse', label: 'Solo Caballitos' },
  { key: 'star', label: 'Solo Estrellas' },
  { key: 'puzzle', label: 'Solo Oportunidades' },
  { key: 'dog', label: 'Solo Lastres' },
];

export function WhatIfSimulator({ report }: WhatIfSimulatorProps) {
  const [priceDelta, setPriceDelta] = useState(0);
  const [costDeltaPct, setCostDeltaPct] = useState(0);
  const [volumeDeltaPct, setVolumeDeltaPct] = useState(0);
  const [target, setTarget] = useState<MenuMatrixClass | 'all'>('workhorse');

  const simulation = useMemo(
    () =>
      simulateWhatIf(report.byProduct, {
        priceDelta,
        costDeltaPct,
        volumeDeltaPct,
        targetBcg: target === 'all' ? undefined : [target],
      }),
    [report.byProduct, priceDelta, costDeltaPct, volumeDeltaPct, target]
  );

  return (
    <section className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Simulador “¿Y si...?” (en memoria)</h2>
          <p className="text-xs text-neutral-400">
            Prueba escenarios de precio, costo o volumen sin modificar un solo dato real en la BD.
          </p>
        </div>
        <Link
          href="/admin"
          className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-xs font-mono font-semibold"
        >
          Aplicar en /admin →
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {TARGET_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            onClick={() => setTarget(opt.key)}
            className={`px-3 py-1.5 rounded-full text-xs font-mono border cursor-pointer ${
              target === opt.key
                ? 'bg-amber-500/20 border-amber-500/45 text-amber-200'
                : 'bg-white/[0.03] border-white/[0.09] text-neutral-400 hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#09090b] border border-white/[0.06] p-4 space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-neutral-300">Ajuste Precio</span>
            <span className="text-amber-300">
              {priceDelta >= 0 ? '+' : ''}${priceDelta.toFixed(2)} CAD
            </span>
          </div>
          <input
            type="range"
            min={-3}
            max={5}
            step={0.25}
            value={priceDelta}
            onChange={(e) => setPriceDelta(Number(e.target.value))}
            className="w-full accent-amber-400"
          />
        </div>

        <div className="rounded-xl bg-[#09090b] border border-white/[0.06] p-4 space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-neutral-300">Variación Costo</span>
            <span className="text-emerald-300">
              {costDeltaPct >= 0 ? '+' : ''}
              {costDeltaPct}%
            </span>
          </div>
          <input
            type="range"
            min={-30}
            max={30}
            step={1}
            value={costDeltaPct}
            onChange={(e) => setCostDeltaPct(Number(e.target.value))}
            className="w-full accent-emerald-400"
          />
        </div>

        <div className="rounded-xl bg-[#09090b] border border-white/[0.06] p-4 space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-neutral-300">Variación Volumen</span>
            <span className="text-sky-300">
              {volumeDeltaPct >= 0 ? '+' : ''}
              {volumeDeltaPct}%
            </span>
          </div>
          <input
            type="range"
            min={-30}
            max={30}
            step={1}
            value={volumeDeltaPct}
            onChange={(e) => setVolumeDeltaPct(Number(e.target.value))}
            className="w-full accent-sky-400"
          />
        </div>
      </div>

      {/* Results */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#09090b] border border-white/[0.07] p-4 space-y-1">
          <span className="text-[11px] font-mono text-neutral-400">Ganancia Base</span>
          <div className="text-xl font-bold font-mono text-white">
            ${simulation.baselineGrossProfitCad.toFixed(2)}
          </div>
          <span className="text-[10px] font-mono text-neutral-500">
            Margen: {simulation.baselineMarginPct !== null ? `${simulation.baselineMarginPct.toFixed(1)}%` : '—'}
          </span>
        </div>

        <div className="rounded-xl bg-[#09090b] border border-emerald-500/30 p-4 space-y-1">
          <span className="text-[11px] font-mono text-emerald-300">Ganancia Proyectada</span>
          <div className="text-xl font-bold font-mono text-emerald-300">
            ${simulation.projectedGrossProfitCad.toFixed(2)}
          </div>
          <span className="text-[10px] font-mono text-emerald-200/80">
            Margen: {simulation.projectedMarginPct !== null ? `${simulation.projectedMarginPct.toFixed(1)}%` : '—'}
          </span>
        </div>

        <div className="rounded-xl bg-[#09090b] border border-white/[0.07] p-4 space-y-1">
          <span className="text-[11px] font-mono text-neutral-400">Diferencia Neta</span>
          <div
            className={`text-xl font-bold font-mono ${
              simulation.profitDeltaCad >= 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {simulation.profitDeltaCad >= 0 ? '+' : ''}${simulation.profitDeltaCad.toFixed(2)}
          </div>
          <span className="text-[10px] font-mono text-neutral-500">
            {simulation.affectedProductsCount} afectados · {simulation.skippedPendingCostCount} sin costo omitidos
          </span>
        </div>
      </div>
    </section>
  );
}
