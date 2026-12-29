'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Product } from '@/types/domain';
import type { FinanceReportDTO } from '@/lib/db/queries';
import type { ExpenseRecord } from '@/lib/finance/analytics';
import { DEFAULT_TIMEZONE, getTodayDateString } from '@/lib/utils/timeRange';
import { createRealtimeSubscription } from '@/lib/utils/realtimeClient';
import { FinanceSummaryCards } from './_components/FinanceSummaryCards';
import { ProductProfitTable } from './_components/ProductProfitTable';
import { MenuMatrixChart } from './_components/MenuMatrixChart';
import { HourlySalesChart } from './_components/HourlySalesChart';
import { ProductCostsPanel } from './_components/ProductCostsPanel';
import { ExpensesPanel } from './_components/ExpensesPanel';
import { WhatIfSimulator } from './_components/WhatIfSimulator';

type FinanceTab = 'summary' | 'products' | 'matrix' | 'costs' | 'expenses' | 'simulator';

function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${String(next.getUTCFullYear()).padStart(4, '0')}-${String(
    next.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
}

function getMonthStartString(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

export default function FinancePage() {
  const todayBogota = getTodayDateString(DEFAULT_TIMEZONE);
  const [fromDate, setFromDate] = useState<string>(() => getMonthStartString(todayBogota));
  const [toDate, setToDate] = useState<string>(todayBogota);
  const [includeActive, setIncludeActive] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<FinanceTab>('summary');
  const [focusProductId, setFocusProductId] = useState<string | null>(null);

  const [report, setReport] = useState<FinanceReportDTO | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);

  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [expensesTotal, setExpensesTotal] = useState<number>(0);
  const [expensesLoading, setExpensesLoading] = useState(true);

  const [sseConnected, setSseConnected] = useState(false);

  const fetchReport = useCallback(async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      const params = new URLSearchParams({
        from: fromDate,
        to: toDate,
        tz: DEFAULT_TIMEZONE,
        includeActive: includeActive ? '1' : '0',
      });
      const res = await fetch(`/api/finance/report?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Error cargando reporte financiero');
      }
      setReport(data as FinanceReportDTO);
    } catch (err: any) {
      setReportError(err?.message || 'Error de red cargando finanzas');
    } finally {
      setReportLoading(false);
    }
  }, [fromDate, toDate, includeActive]);

  const fetchProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const res = await fetch('/api/admin/products', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setProducts((data.products as Product[]) || []);
      }
    } finally {
      setProductsLoading(false);
    }
  }, []);

  const fetchExpenses = useCallback(async () => {
    setExpensesLoading(true);
    try {
      const params = new URLSearchParams({ from: fromDate, to: toDate });
      const res = await fetch(`/api/finance/expenses?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setExpenses((data.expenses as ExpenseRecord[]) || []);
        setExpensesTotal(Number(data.total ?? 0));
      }
    } finally {
      setExpensesLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    fetchReport();
    fetchExpenses();
  }, [fetchReport, fetchExpenses]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Live refresh on SSE events
  useEffect(() => {
    const subscription = createRealtimeSubscription({
      onOpen: ({ isReconnect }) => {
        setSseConnected(true);
        if (isReconnect) {
          fetchReport();
          fetchExpenses();
        }
      },
      onError: () => setSseConnected(false),
      listeners: {
        ORDER_CREATED: () => fetchReport(),
        ORDER_STATUS_CHANGED: () => fetchReport(),
        RATING_SUBMITTED: () => fetchReport(),
      },
    });
    return () => subscription.close();
  }, [fetchReport, fetchExpenses]);

  const applyPreset = (preset: 'today' | 'yesterday' | '7d' | 'month') => {
    const today = getTodayDateString(DEFAULT_TIMEZONE);
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'yesterday') {
      const y = shiftDateString(today, -1);
      setFromDate(y);
      setToDate(y);
    } else if (preset === '7d') {
      setFromDate(shiftDateString(today, -6));
      setToDate(today);
    } else {
      setFromDate(getMonthStartString(today));
      setToDate(today);
    }
  };

  const handleCostUpdated = useCallback(
    (id: string, nextCost: number | null) => {
      setProducts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, unit_cost: nextCost } : p))
      );
      fetchReport();
    },
    [fetchReport]
  );

  const handleJumpToCosts = useCallback((productId: string) => {
    setFocusProductId(productId);
    setActiveTab('costs');
  }, []);

  const TABS: Array<{ id: FinanceTab; label: string }> = [
    { id: 'summary', label: 'Resumen' },
    { id: 'products', label: 'Platos / Combos / Extras' },
    { id: 'matrix', label: 'Matriz BCG & Horas' },
    { id: 'costs', label: 'Costos por Plato' },
    { id: 'expenses', label: 'Gastos & Merma' },
    { id: 'simulator', label: 'Simulador ¿Y si...?' },
  ];

  return (
    <main className="min-h-screen bg-[#09090b] text-neutral-200 flex flex-col font-sans">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0c0c0e]/90 backdrop-blur-xl px-4 md:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-serif font-bold text-lg"
            >
              B
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-white">Finanzas & Rentabilidad</h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                  /finance
                </span>
              </div>
              <p className="text-[11px] font-mono text-neutral-400">
                COGS histórico · Ganancia real · BCG × ★ · Simulador
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Link
              href="/admin"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] font-mono text-[11px] text-neutral-300"
            >
              ⚙️ Admin
            </Link>
            <Link
              href="/kiosk"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] font-mono text-[11px] text-neutral-300"
            >
              📱 Kiosko
            </Link>
            <Link
              href="/kitchen"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] font-mono text-[11px] text-neutral-300"
            >
              🍳 Cocina
            </Link>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.06] text-neutral-400">
              <span
                className={`w-2 h-2 rounded-full ${
                  sseConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-500'
                }`}
              />
              <span className="text-[11px] font-mono">
                {sseConnected ? 'SSE En vivo' : 'Reconectando'}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto w-full px-4 md:px-6 py-6 space-y-6 flex-1">
        {/* Range Controls */}
        <section className="rounded-2xl bg-[#131316] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'today', label: 'Hoy' },
              { id: 'yesterday', label: 'Ayer' },
              { id: '7d', label: 'Últimos 7 días' },
              { id: 'month', label: 'Este mes' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as 'today' | 'yesterday' | '7d' | 'month')}
                className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-amber-500/20 border border-white/[0.08] text-neutral-200 font-mono text-[11px] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => e.target.value && setFromDate(e.target.value)}
              className="rounded-lg bg-[#09090b] border border-white/[0.1] px-2.5 py-1 text-white"
            />
            <span className="text-neutral-500">→</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => e.target.value && setToDate(e.target.value)}
              className="rounded-lg bg-[#09090b] border border-white/[0.1] px-2.5 py-1 text-white"
            />
            <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#09090b] border border-white/[0.1] text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeActive}
                onChange={(e) => setIncludeActive(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Incluir activas</span>
            </label>
          </div>
        </section>

        {/* Sub-view Tabs */}
        <nav className="flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-200'
                  : 'bg-[#131316] border-white/[0.08] text-neutral-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {reportError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
            {reportError}
          </div>
        )}

        {reportLoading && !report ? (
          <div className="h-48 rounded-2xl bg-[#131316] border border-white/[0.06] animate-pulse" />
        ) : report ? (
          <>
            {activeTab === 'summary' && (
              <div className="space-y-6">
                <FinanceSummaryCards report={report} />
                <HourlySalesChart hourly={report.hourly} tz={report.range.tz} />
              </div>
            )}
            {activeTab === 'products' && (
              <ProductProfitTable report={report} onJumpToCosts={handleJumpToCosts} />
            )}
            {activeTab === 'matrix' && (
              <div className="space-y-6">
                <MenuMatrixChart report={report} />
                <HourlySalesChart hourly={report.hourly} tz={report.range.tz} />
              </div>
            )}
            {activeTab === 'costs' && (
              <ProductCostsPanel
                products={products}
                loading={productsLoading}
                focusProductId={focusProductId}
                onCostUpdated={handleCostUpdated}
              />
            )}
            {activeTab === 'expenses' && (
              <ExpensesPanel
                expenses={expenses}
                total={expensesTotal}
                defaultDate={todayBogota}
                loading={expensesLoading}
                onChanged={() => {
                  fetchExpenses();
                  fetchReport();
                }}
              />
            )}
            {activeTab === 'simulator' && <WhatIfSimulator report={report} />}
          </>
        ) : null}
      </div>
    </main>
  );
}
