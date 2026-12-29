'use client';

import React from 'react';
import type { FinanceReportDTO } from '@/lib/db/queries';

interface FinanceSummaryCardsProps {
  report: FinanceReportDTO;
}

function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(2)} CAD`;
}

function DeltaPill({ delta }: { delta: number | null }) {
  if (delta === null || !Number.isFinite(delta)) {
    return (
      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.04] text-neutral-500">
        sin base prev.
      </span>
    );
  }
  const positive = delta >= 0;
  return (
    <span
      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
        positive
          ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
          : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
      }`}
    >
      {positive ? '▲' : '▼'} {positive ? '+' : ''}
      {delta.toFixed(1)}% vs ant.
    </span>
  );
}

export function FinanceSummaryCards({ report }: FinanceSummaryCardsProps) {
  const { summary, comparisonPrevPeriod } = report;
  const { costCoverage } = summary;

  return (
    <section className="space-y-4" aria-label="Resumen ejecutivo financiero">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Ventas Brutas / Descuentos */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
              Ventas Brutas
            </span>
            <DeltaPill delta={comparisonPrevPeriod.grossSalesDeltaPct} />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {formatMoney(summary.grossSales)}
          </div>
          <div className="text-[11px] font-mono text-sky-300 pt-2 border-t border-white/[0.06] flex justify-between">
            <span>Desc. Combos</span>
            <span>-{formatMoney(summary.comboDiscounts)}</span>
          </div>
        </div>

        {/* Ingresos Netos (Caja) */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
              Ingresos Netos (Caja)
            </span>
            <DeltaPill delta={comparisonPrevPeriod.netRevenueDeltaPct} />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-300">
            {formatMoney(summary.netRevenue)}
          </div>
          <div className="text-[11px] font-mono text-neutral-400 pt-2 border-t border-white/[0.06] flex justify-between">
            <span>{summary.ordersCount} órdenes</span>
            <span>Ticket: {formatMoney(summary.avgTicket)}</span>
          </div>
        </div>

        {/* Ganancia Bruta & COGS */}
        <div className="rounded-2xl bg-[#131316] border border-emerald-500/20 p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
              Ganancia Bruta
            </span>
            <DeltaPill delta={comparisonPrevPeriod.grossProfitDeltaPct} />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-300">
            {summary.grossProfit !== null ? formatMoney(summary.grossProfit) : 'Costo pendiente'}
          </div>
          <div className="text-[11px] font-mono text-neutral-400 pt-2 border-t border-white/[0.06] flex justify-between">
            <span>COGS: {formatMoney(summary.cogs)}</span>
            <span className="text-emerald-200">
              Margen: {summary.grossMarginPct !== null ? `${summary.grossMarginPct.toFixed(1)}%` : '—'}
            </span>
          </div>
        </div>

        {/* Gastos & Utilidad Neta */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400">
              Utilidad Neta Estimada
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.05] text-neutral-400">
              post-gastos
            </span>
          </div>
          <div
            className={`text-2xl font-bold font-mono ${
              summary.netProfit === null
                ? 'text-neutral-400'
                : summary.netProfit >= 0
                ? 'text-white'
                : 'text-rose-300'
            }`}
          >
            {formatMoney(summary.netProfit)}
          </div>
          <div className="text-[11px] font-mono text-neutral-400 pt-2 border-t border-white/[0.06] flex justify-between">
            <span>Gastos período</span>
            <span className="text-rose-300">-{formatMoney(summary.totalExpenses)}</span>
          </div>
        </div>
      </div>

      {/* Cost Coverage Bar */}
      <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <span>Cobertura de costos unitarios</span>
            <span className="font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-500/30 text-[11px]">
              {costCoverage.costedProducts}/{costCoverage.totalProducts} platos ({costCoverage.percentage.toFixed(1)}%)
            </span>
          </div>
          <p className="text-[11px] text-neutral-400">
            {summary.hasPendingCostLines
              ? 'Hay líneas vendidas sin snapshot de costo: se marcan "Costo pendiente" y jamás se calcula margen 100% falso.'
              : costCoverage.costedProducts === 0
              ? 'Carga unit_cost en la pestaña "Costos por Plato" para activar el cálculo real de COGS y margen bruto.'
              : 'Los márgenes reportados se calculan estrictamente sobre ingresos netos con costo histórico congelado.'}
          </p>
        </div>

        <div className="w-full sm:w-56 h-2.5 rounded-full bg-white/[0.07] overflow-hidden shrink-0">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all"
            style={{ width: `${Math.min(100, Math.max(0, costCoverage.percentage))}%` }}
          />
        </div>
      </div>
    </section>
  );
}
