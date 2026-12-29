'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { CategoryWithProducts, Product } from '@/types/domain';
import type { AdminDailyMetrics } from '@/lib/admin/metrics';
import { DEFAULT_TIMEZONE, getTodayDateString } from '@/lib/utils/timeRange';
import { createRealtimeSubscription } from '@/lib/utils/realtimeClient';
import { AdminMetricsGrid } from './_components/AdminMetricsGrid';
import { AdminRatingsPanel } from './_components/AdminRatingsPanel';
import { AdminCatalogPanel } from './_components/AdminCatalogPanel';

export default function AdminPage() {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getTodayDateString(DEFAULT_TIMEZONE)
  );
  const [metrics, setMetrics] = useState<AdminDailyMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  const [categories, setCategories] = useState<CategoryWithProducts[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [sseConnected, setSseConnected] = useState<boolean>(false);

  const fetchMetrics = useCallback(async (dateStr: string) => {
    setMetricsLoading(true);
    setMetricsError(null);
    try {
      const params = new URLSearchParams({
        date: dateStr,
        tz: DEFAULT_TIMEZONE,
      });
      const res = await fetch(`/api/admin/metrics?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Error cargando KPIs del día');
      }
      setMetrics(data.metrics as AdminDailyMetrics);
    } catch (err: any) {
      setMetricsError(err?.message || 'Error de conexión al cargar métricas');
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  const fetchCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetch('/api/admin/products', { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Error cargando catálogo operativo');
      }
      setCategories((data.categories as CategoryWithProducts[]) || []);
      setProducts((data.products as Product[]) || []);
    } catch (err: any) {
      setCatalogError(err?.message || 'Error de conexión al cargar productos');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  // Load catalog on mount
  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Load metrics whenever selectedDate changes
  useEffect(() => {
    fetchMetrics(selectedDate);
  }, [fetchMetrics, selectedDate]);

  // Subscribe to SSE for live KPI & catalog refreshes
  useEffect(() => {
    const subscription = createRealtimeSubscription({
      onOpen: ({ isReconnect }) => {
        setSseConnected(true);
        if (isReconnect) {
          fetchMetrics(selectedDate);
          fetchCatalog();
        }
      },
      onError: () => {
        setSseConnected(false);
      },
      listeners: {
        ORDER_CREATED: () => {
          fetchMetrics(selectedDate);
        },
        ORDER_STATUS_CHANGED: () => {
          fetchMetrics(selectedDate);
        },
        RATING_SUBMITTED: () => {
          fetchMetrics(selectedDate);
        },
        CATALOG_UPDATED: () => {
          fetchCatalog();
        },
      },
    });

    return () => {
      subscription.close();
    };
  }, [fetchCatalog, fetchMetrics, selectedDate]);

  const handleProductUpdated = useCallback((updated: Product) => {
    setProducts((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
    );
    setCategories((prev) =>
      prev.map((cat) =>
        cat.id === updated.category_id
          ? {
              ...cat,
              products: cat.products.map((item) =>
                item.id === updated.id ? { ...item, ...updated } : item
              ),
            }
          : cat
      )
    );
  }, []);

  const todayBogota = getTodayDateString(DEFAULT_TIMEZONE);

  return (
    <main className="min-h-screen bg-[#09090b] text-neutral-200 flex flex-col font-sans selection:bg-amber-500/20 selection:text-amber-300">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0c0c0e]/90 backdrop-blur-xl px-4 md:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-serif font-bold text-lg hover:bg-amber-500/20 transition-colors"
              title="Inicio Bistro OS"
            >
              B
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold text-white tracking-tight">
                  Panel Operativo
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-rose-300">
                  /admin
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 font-mono">
                86 / Agotado · Precios en vivo · KPIs diarios
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Date Picker */}
            <div className="flex items-center gap-1.5 bg-[#131316] border border-white/[0.08] rounded-lg px-2.5 py-1">
              <label htmlFor="admin-date-picker" className="text-[11px] font-mono text-neutral-400">
                Fecha:
              </label>
              <input
                id="admin-date-picker"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-transparent text-xs font-mono text-white focus:outline-none"
              />
              {selectedDate !== todayBogota && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayBogota)}
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/30"
                >
                  Hoy
                </button>
              )}
            </div>

            {/* Quick Station Links */}
            <Link
              href="/kiosk"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-neutral-300 hover:text-white font-mono text-[11px]"
            >
              📱 Kiosko
            </Link>
            <Link
              href="/kitchen"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-neutral-300 hover:text-white font-mono text-[11px]"
            >
              🍳 Cocina
            </Link>
            <Link
              href="/board"
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-neutral-300 hover:text-white font-mono text-[11px]"
            >
              📺 Turnos
            </Link>
            <Link
              href="/finance"
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 font-mono text-[11px]"
            >
              💰 Abrir Finanzas Completas →
            </Link>

            {/* SSE Indicator */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.06] text-neutral-400">
              <span
                className={`w-2 h-2 rounded-full ${
                  sseConnected
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)] animate-pulse'
                    : 'bg-amber-500'
                }`}
              />
              <span className="text-[11px] font-mono">
                {sseConnected ? 'SSE En vivo' : 'Reconectando...'}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto w-full px-4 md:px-6 py-6 space-y-8 flex-1">
        {(metricsError || catalogError) && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
            <span>{metricsError || catalogError}</span>
            <button
              type="button"
              onClick={() => {
                fetchMetrics(selectedDate);
                fetchCatalog();
              }}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-mono"
            >
              Reintentar
            </button>
          </div>
        )}

        <AdminMetricsGrid
          metrics={metrics}
          loading={metricsLoading}
          dateLabel={selectedDate}
          tz={DEFAULT_TIMEZONE}
        />

        <AdminRatingsPanel
          ratings={metrics?.ratings ?? null}
          loading={metricsLoading}
        />

        <AdminCatalogPanel
          categories={categories}
          products={products}
          loading={catalogLoading}
          onProductUpdated={handleProductUpdated}
        />
      </div>
    </main>
  );
}
