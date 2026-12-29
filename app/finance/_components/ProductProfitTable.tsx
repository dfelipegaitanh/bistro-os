'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import type { FinanceReportDTO } from '@/lib/db/queries';
import { buildCsvExport, type MenuMatrixClass } from '@/lib/finance/analytics';

interface ProductProfitTableProps {
  report: FinanceReportDTO;
  onJumpToCosts: (productId: string) => void;
}

type SortKey = 'revenue_cad' | 'units_total' | 'gross_profit_cad' | 'gross_margin_pct' | 'avg_rating';

const BCG_BADGE: Record<MenuMatrixClass, { label: string; className: string }> = {
  star: {
    label: 'Estrella',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  workhorse: {
    label: 'Caballito',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
  puzzle: {
    label: 'Oportunidad',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  dog: {
    label: 'Lastre',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  },
  pending_cost: {
    label: 'Costo pendiente',
    className: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/35',
  },
};

export function ProductProfitTable({ report, onJumpToCosts }: ProductProfitTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('revenue_cad');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const sortedProducts = useMemo(() => {
    const copy = [...report.byProduct];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const aNum = av === null || av === undefined ? -Infinity : Number(av);
      const bNum = bv === null || bv === undefined ? -Infinity : Number(bv);
      return sortDir === 'desc' ? bNum - aNum : aNum - bNum;
    });
    return copy;
  }, [report.byProduct, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvExport(
      sortedProducts.map((p) => ({
        product_id: p.product_id,
        product_name: p.product_name,
        category_name: p.category_name,
        units_total: p.units_total,
        units_solo: p.units_solo,
        units_combo: p.units_combo,
        revenue_cad: p.revenue_cad,
        cogs_cad: p.cogs_cad ?? 'PENDIENTE',
        gross_profit_cad: p.gross_profit_cad ?? 'PENDIENTE',
        gross_margin_pct: p.gross_margin_pct ?? 'PENDIENTE',
        avg_rating: p.avg_rating ?? '',
        rating_count: p.rating_count,
        bcg: BCG_BADGE[p.bcg].label,
      })),
      [
        { key: 'product_id', label: 'ID' },
        { key: 'product_name', label: 'Plato' },
        { key: 'category_name', label: 'Categoría' },
        { key: 'units_total', label: 'Unidades Total' },
        { key: 'units_solo', label: 'Sueltas' },
        { key: 'units_combo', label: 'En Combo' },
        { key: 'revenue_cad', label: 'Ingresos CAD' },
        { key: 'cogs_cad', label: 'COGS CAD' },
        { key: 'gross_profit_cad', label: 'Ganancia Bruta CAD' },
        { key: 'gross_margin_pct', label: 'Margen %' },
        { key: 'avg_rating', label: 'Estrellas' },
        { key: 'rating_count', label: 'Votos' },
        { key: 'bcg', label: 'Matriz BCG' },
      ]
    );

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bistro-finance-${report.range.from}_${report.range.to}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-6">
      {/* Main Product Table */}
      <div className="rounded-2xl bg-[#131316] border border-white/[0.07] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Rentabilidad por Plato ({sortedProducts.length})
            </h2>
            <p className="text-xs text-neutral-400">
              Unidades sueltas vs combo, costo histórico congelado, margen % y calificación ★.
            </p>
          </div>
          <button
            type="button"
            disabled={sortedProducts.length === 0}
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-xs font-mono font-semibold disabled:opacity-40 cursor-pointer"
          >
            ⬇ Exportar CSV
          </button>
        </div>

        {sortedProducts.length === 0 ? (
          <p className="p-8 text-center text-xs text-neutral-500">
            No hay ventas registradas para el rango seleccionado.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0e0e12] text-neutral-400 font-mono uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Plato / Categoría</th>
                  <th className="px-3 py-3 cursor-pointer hover:text-white" onClick={() => toggleSort('units_total')}>
                    Uds (Suelto/Combo)
                  </th>
                  <th className="px-3 py-3 cursor-pointer hover:text-white" onClick={() => toggleSort('revenue_cad')}>
                    Ingresos
                  </th>
                  <th className="px-3 py-3">Costo COGS</th>
                  <th className="px-3 py-3 cursor-pointer hover:text-white" onClick={() => toggleSort('gross_profit_cad')}>
                    Ganancia
                  </th>
                  <th className="px-3 py-3 cursor-pointer hover:text-white" onClick={() => toggleSort('gross_margin_pct')}>
                    Margen %
                  </th>
                  <th className="px-3 py-3 cursor-pointer hover:text-white" onClick={() => toggleSort('avg_rating')}>
                    Nota ★
                  </th>
                  <th className="px-3 py-3">BCG</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {sortedProducts.map((p) => {
                  const badge = BCG_BADGE[p.bcg];
                  return (
                    <tr key={p.product_id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">{p.product_name}</div>
                        <div className="text-[10px] font-mono text-neutral-500">
                          {p.category_name}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-neutral-200">
                        {p.units_total}{' '}
                        <span className="text-[10px] text-neutral-500">
                          ({p.units_solo}/{p.units_combo})
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-white">
                        ${p.revenue_cad.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 font-mono text-neutral-300">
                        {p.cogs_cad !== null ? `$${p.cogs_cad.toFixed(2)}` : (
                          <span className="text-yellow-300/90 text-[10px]">Pendiente</span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono text-emerald-300">
                        {p.gross_profit_cad !== null ? `$${p.gross_profit_cad.toFixed(2)}` : '—'}
                      </td>
                      <td className="px-3 py-3 font-mono text-neutral-200">
                        {p.gross_margin_pct !== null ? `${p.gross_margin_pct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-3 py-3 font-mono text-amber-300">
                        {p.avg_rating !== null && p.rating_count > 0
                          ? `★ ${p.avg_rating.toFixed(1)} (${p.rating_count})`
                          : '—'}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block text-[10px] font-mono px-2 py-0.5 rounded-full border whitespace-nowrap ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => onJumpToCosts(p.product_id)}
                          className="text-[10px] font-mono text-amber-300 hover:text-amber-200 underline cursor-pointer"
                        >
                          Costo
                        </button>
                        <Link
                          href={`/recipes/${p.product_id}`}
                          className="text-[10px] font-mono text-neutral-400 hover:text-white underline"
                        >
                          Receta
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Category, Combos & Paid Extras Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* By Category */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Por Categoría</h3>
          {report.byCategory.length === 0 ? (
            <p className="text-xs text-neutral-500">Sin datos.</p>
          ) : (
            <ul className="space-y-2">
              {report.byCategory.map((c) => (
                <li
                  key={c.category_id}
                  className="flex items-center justify-between gap-2 text-xs border-b border-white/[0.05] pb-2"
                >
                  <div className="min-w-0">
                    <span className="text-white font-medium block truncate">{c.category_name}</span>
                    <span className="text-[10px] font-mono text-neutral-500">{c.units_total} uds</span>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    <span className="text-white block">${c.revenue_cad.toFixed(2)}</span>
                    <span className="text-[10px] text-emerald-300">
                      {c.gross_margin_pct !== null ? `${c.gross_margin_pct.toFixed(1)}% mg` : 'costo pend.'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Combos Criollos Summary */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Combos Criollos vs Sueltas</h3>
          <div className="space-y-2 text-xs font-mono">
            <div className="flex justify-between">
              <span className="text-neutral-400">Órdenes con combo</span>
              <span className="text-emerald-300">{report.combosSummary.comboOrdersCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-400">Ingresos combo</span>
              <span className="text-white">${report.combosSummary.comboRevenueCad.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-400">Ticket prom. combo</span>
              <span className="text-amber-300">${report.combosSummary.avgTicketComboCad.toFixed(2)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-white/[0.06]">
              <span className="text-neutral-400">Órdenes sin combo</span>
              <span className="text-neutral-200">{report.combosSummary.soloOrdersCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-400">Ticket prom. suelto</span>
              <span className="text-neutral-200">${report.combosSummary.avgTicketSoloCad.toFixed(2)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-white/[0.06]">
              <span className="text-neutral-400">Total descuentos</span>
              <span className="text-sky-300">-${report.combosSummary.comboDiscountsCad.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Paid Extras */}
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Extras Pagados</h3>
          {report.byExtra.length === 0 ? (
            <p className="text-xs text-neutral-500">Sin extras vendidos en este período.</p>
          ) : (
            <ul className="space-y-2">
              {report.byExtra.map((ex) => (
                <li
                  key={ex.extra_id || ex.extra_name}
                  className="flex items-center justify-between gap-2 text-xs border-b border-white/[0.05] pb-2"
                >
                  <div>
                    <span className="text-white block">{ex.extra_name}</span>
                    <span className="text-[10px] font-mono text-neutral-500">{ex.units_sold} uds</span>
                  </div>
                  <span className="font-mono text-amber-300">${ex.revenue_cad.toFixed(2)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
