'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import type { CategoryWithProducts, Product } from '@/types/domain';
import {
  AdminAvailabilityFilter,
  computeAdminCatalogStats,
  filterAdminProducts,
  formatCad,
  parsePriceInput,
} from '@/lib/admin/catalog';

interface AdminCatalogPanelProps {
  categories: CategoryWithProducts[];
  products: Product[];
  loading: boolean;
  onProductUpdated: (updated: Product) => void;
}

export function AdminCatalogPanel({
  categories,
  products,
  loading,
  onProductUpdated,
}: AdminCatalogPanelProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<AdminAvailabilityFilter>('ALL');

  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [busyById, setBusyById] = useState<Record<string, 'toggle' | 'price' | undefined>>({});
  const [errorById, setErrorById] = useState<Record<string, string | undefined>>({});
  const [savedNoticeById, setSavedNoticeById] = useState<Record<string, string | undefined>>({});

  const stats = useMemo(() => computeAdminCatalogStats(products), [products]);

  const filteredProducts = useMemo(
    () =>
      filterAdminProducts(products, {
        search,
        categoryId: selectedCategory,
        availability: availabilityFilter,
      }),
    [products, search, selectedCategory, availabilityFilter]
  );

  const showSavedNotice = (productId: string, label: string) => {
    setSavedNoticeById((prev) => ({ ...prev, [productId]: label }));
    setTimeout(() => {
      setSavedNoticeById((prev) => {
        if (prev[productId] !== label) return prev;
        const next = { ...prev };
        delete next[productId];
        return next;
      });
    }, 2500);
  };

  const handleToggleAvailability = async (product: Product) => {
    const nextAvailable = !product.is_available;
    setBusyById((prev) => ({ ...prev, [product.id]: 'toggle' }));
    setErrorById((prev) => ({ ...prev, [product.id]: undefined }));

    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_available: nextAvailable }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.product) {
        throw new Error(data?.error || 'No se pudo actualizar disponibilidad');
      }

      onProductUpdated(data.product as Product);
      showSavedNotice(product.id, nextAvailable ? 'Disponible en Kiosko' : 'Marcado AGOTADO (86)');
    } catch (err: any) {
      setErrorById((prev) => ({
        ...prev,
        [product.id]: err?.message || 'Error al cambiar disponibilidad',
      }));
    } finally {
      setBusyById((prev) => ({ ...prev, [product.id]: undefined }));
    }
  };

  const handleSavePrice = async (product: Product) => {
    const rawDraft = priceDrafts[product.id] ?? product.base_price.toFixed(2);
    const parsed = parsePriceInput(rawDraft);
    if (!parsed.valid || parsed.value === undefined) {
      setErrorById((prev) => ({
        ...prev,
        [product.id]: parsed.error || 'Precio inválido',
      }));
      return;
    }

    setBusyById((prev) => ({ ...prev, [product.id]: 'price' }));
    setErrorById((prev) => ({ ...prev, [product.id]: undefined }));

    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_price: parsed.value }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.product) {
        throw new Error(data?.error || 'No se pudo actualizar el precio');
      }

      const updated = data.product as Product;
      onProductUpdated(updated);
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      showSavedNotice(product.id, `Precio guardado (${formatCad(updated.base_price)})`);
    } catch (err: any) {
      setErrorById((prev) => ({
        ...prev,
        [product.id]: err?.message || 'Error al guardar precio',
      }));
    } finally {
      setBusyById((prev) => ({ ...prev, [product.id]: undefined }));
    }
  };

  return (
    <section className="space-y-5" aria-label="Control de catálogo 86 y precios">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">
            Control de Catálogo: 86 / Agotado y Precios en Vivo
          </h2>
          <p className="text-xs text-neutral-400">
            Cada cambio persiste en PostgreSQL y dispara <span className="font-mono text-amber-300">CATALOG_UPDATED</span> al kiosko en milisegundos.
          </p>
        </div>

        {/* Global Availability Counters */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <button
            type="button"
            onClick={() => setAvailabilityFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg border transition-colors ${
              availabilityFilter === 'ALL'
                ? 'bg-white/10 border-white/25 text-white'
                : 'bg-[#131316] border-white/[0.08] text-neutral-400 hover:text-white'
            }`}
          >
            Todos ({stats.total})
          </button>
          <button
            type="button"
            onClick={() => setAvailabilityFilter('AVAILABLE')}
            className={`px-3 py-1.5 rounded-lg border transition-colors ${
              availabilityFilter === 'AVAILABLE'
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                : 'bg-[#131316] border-white/[0.08] text-emerald-400/80 hover:border-emerald-500/30'
            }`}
          >
            Disponibles ({stats.available})
          </button>
          <button
            type="button"
            onClick={() => setAvailabilityFilter('SOLD_OUT')}
            className={`px-3 py-1.5 rounded-lg border transition-colors ${
              availabilityFilter === 'SOLD_OUT'
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                : 'bg-[#131316] border-white/[0.08] text-rose-400/90 hover:border-rose-500/30'
            }`}
          >
            AGOTADO 86 ({stats.soldOut})
          </button>
        </div>
      </div>

      {/* Search + Category Filters */}
      <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500 text-sm">
              🔍
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar plato por nombre, descripción o ID (ej. limonada, pepperoni, chicharrón)..."
              className="w-full pl-10 pr-16 py-2.5 rounded-xl bg-[#0b0b0e] border border-white/[0.09] text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-500/60"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 hover:text-white px-2 py-0.5 rounded bg-white/[0.06]"
              >
                Limpiar
              </button>
            )}
          </div>
          <div className="flex items-center text-xs font-mono text-neutral-400 px-2">
            Mostrando {filteredProducts.length} de {products.length}
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
              selectedCategory === 'ALL'
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                : 'bg-white/[0.03] border-white/[0.08] text-neutral-400 hover:text-white'
            }`}
          >
            Todas las categorías
          </button>
          {categories.map((cat) => {
            const catStat = stats.byCategory[cat.id];
            const soldOutCount = catStat?.soldOut ?? 0;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                    : 'bg-white/[0.03] border-white/[0.08] text-neutral-400 hover:text-white'
                }`}
              >
                <span>{cat.name}</span>
                {soldOutCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-rose-500/25 text-rose-200 border border-rose-500/40">
                    {soldOutCount} 86
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Product Cards Grid */}
      {loading && products.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div
              key={idx}
              className="h-44 rounded-2xl bg-[#131316] border border-white/[0.06] animate-pulse"
            />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-10 text-center space-y-2">
          <p className="text-sm text-neutral-300">
            No se encontraron productos con los filtros actuales.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedCategory('ALL');
              setAvailabilityFilter('ALL');
            }}
            className="text-xs font-mono text-amber-400 hover:text-amber-300 underline"
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProducts.map((product) => {
            const busyState = busyById[product.id];
            const draftValue =
              priceDrafts[product.id] !== undefined
                ? priceDrafts[product.id]
                : product.base_price.toFixed(2);
            const parsedDraft = parsePriceInput(draftValue);
            const isPriceDirty =
              parsedDraft.valid &&
              parsedDraft.value !== undefined &&
              Math.abs(parsedDraft.value - product.base_price) >= 0.005;
            const errorMsg = errorById[product.id];
            const noticeMsg = savedNoticeById[product.id];

            return (
              <div
                key={product.id}
                className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-4 ${
                  product.is_available
                    ? 'bg-[#131316] border-white/[0.08]'
                    : 'bg-rose-950/20 border-rose-500/35'
                }`}
              >
                {/* Header: Thumbnail + Name + Category */}
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-xl bg-black/40 border border-white/[0.08] overflow-hidden shrink-0 flex items-center justify-center">
                    {product.image_url && product.image_url.startsWith('/') ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className={`w-full h-full object-cover ${
                          product.is_available ? '' : 'grayscale opacity-50'
                        }`}
                      />
                    ) : (
                      <span className="text-2xl">{product.image_url || '🍽️'}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 truncate">
                        {product.category || product.category_id}
                      </span>
                      <Link
                        href={`/recipes/${product.id}`}
                        className="text-[10px] font-mono text-neutral-500 hover:text-amber-300 shrink-0"
                        title="Ver receta"
                      >
                        📖 Receta
                      </Link>
                    </div>
                    <h3
                      className={`text-sm font-semibold leading-snug ${
                        product.is_available ? 'text-white' : 'text-rose-200 line-through'
                      }`}
                    >
                      {product.name}
                    </h3>
                    <p className="text-[11px] font-mono text-neutral-500 truncate">
                      {product.id}
                    </p>
                  </div>
                </div>

                {/* Large Tactile 86 Toggle */}
                <button
                  type="button"
                  disabled={Boolean(busyState)}
                  onClick={() => handleToggleAvailability(product)}
                  className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl font-semibold text-sm transition-all flex items-center justify-between border cursor-pointer disabled:opacity-60 ${
                    product.is_available
                      ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-600/25 hover:bg-rose-600/35 border-rose-500/60 text-rose-100'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        product.is_available ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'
                      }`}
                    />
                    <span>
                      {busyState === 'toggle'
                        ? 'Actualizando...'
                        : product.is_available
                        ? 'Disponible'
                        : 'AGOTADO (86)'}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono opacity-80">
                    {product.is_available ? 'Tocar para 86' : 'Tocar para activar'}
                  </span>
                </button>

                {/* Inline Base Price Editor */}
                <div className="pt-3 border-t border-white/[0.06] space-y-2">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor={`price-${product.id}`}
                      className="text-[11px] font-mono text-neutral-400 shrink-0"
                    >
                      Precio CAD
                    </label>
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-neutral-500">
                        $
                      </span>
                      <input
                        id={`price-${product.id}`}
                        type="number"
                        step="0.25"
                        min="0"
                        inputMode="decimal"
                        value={draftValue}
                        onChange={(e) => {
                          setPriceDrafts((prev) => ({
                            ...prev,
                            [product.id]: e.target.value,
                          }));
                          setErrorById((prev) => ({ ...prev, [product.id]: undefined }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isPriceDirty && !busyState) {
                            handleSavePrice(product);
                          }
                        }}
                        className="w-full pl-7 pr-3 py-2 rounded-lg bg-[#0b0b0e] border border-white/[0.1] text-sm font-mono text-white focus:outline-none focus:border-amber-500/60"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyState) || !isPriceDirty}
                      onClick={() => handleSavePrice(product)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shrink-0 ${
                        isPriceDirty
                          ? 'bg-amber-500 hover:bg-amber-400 text-black cursor-pointer'
                          : 'bg-white/[0.05] text-neutral-500 cursor-not-allowed'
                      }`}
                    >
                      {busyState === 'price' ? '...' : 'Guardar'}
                    </button>
                  </div>

                  {errorMsg && (
                    <p className="text-[11px] text-rose-400 font-mono">{errorMsg}</p>
                  )}
                  {noticeMsg && !errorMsg && (
                    <p className="text-[11px] text-emerald-400 font-mono">✓ {noticeMsg}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
