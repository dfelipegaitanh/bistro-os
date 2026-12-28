'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ALL_RECIPES, RECIPE_CATEGORIES, filterRecipes } from '@/lib/recipes';
import {
  calculatePrepList,
  formatPrepAmount,
  formatPrepListForClipboard,
  type PrepPlanItem,
} from '@/lib/recipes/prepCalculator';
import { RecipesNavbar } from '../_components/RecipesNavbar';

interface PrepPreset {
  id: string;
  label: string;
  description: string;
  items: PrepPlanItem[];
}

const PREP_PRESETS: PrepPreset[] = [
  {
    id: 'turno-clasico',
    label: 'Turno Clásico (35)',
    description: '20 Bogotanas + 10 Doble Pepperoni + 5 Empanaditas',
    items: [
      { productId: 'bogotana-clasica', quantity: 20 },
      { productId: 'pizza-pepperoni-doble', quantity: 10 },
      { productId: 'empanaditas-criollas', quantity: 5 },
    ],
  },
  {
    id: 'viernes-carnivoro',
    label: 'Viernes Carnívoro (60)',
    description: '15 Bogotanas + 15 Chicharroneras + 15 Salchipapas Bogotana + 15 Pizzas 3 Carnes',
    items: [
      { productId: 'bogotana-clasica', quantity: 15 },
      { productId: 'chicharronera-bbq', quantity: 15 },
      { productId: 'salchipapa-bogotana-mixta', quantity: 15 },
      { productId: 'pizza-tres-carnes-colombiana', quantity: 15 },
    ],
  },
  {
    id: 'entradas-postres',
    label: 'Entradas & Postres (25)',
    description: '10 Empanaditas + 5 Yucas + 5 Churros + 5 Obleas',
    items: [
      { productId: 'empanaditas-criollas', quantity: 10 },
      { productId: 'yucas-crocantes', quantity: 5 },
      { productId: 'churros-criollos', quantity: 5 },
      { productId: 'oblea-septima', quantity: 5 },
    ],
  },
];

const KIND_BADGE: Record<'masa' | 'adobo' | 'aderezo', { label: string; className: string }> = {
  masa: {
    label: 'Masa',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  adobo: {
    label: 'Adobo',
    className: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  },
  aderezo: {
    label: 'Aderezo',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
};

export default function RecipesPrepPage() {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [onlySelected, setOnlySelected] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'error'>('idle');

  const recipesById = useMemo(
    () => new Map(ALL_RECIPES.map((r) => [r.productId, r])),
    []
  );

  const selectedPlanItems = useMemo<PrepPlanItem[]>(() => {
    return Object.entries(quantities)
      .filter(([, qty]) => Number.isFinite(qty) && qty > 0)
      .map(([productId, quantity]) => ({ productId, quantity: Math.trunc(quantity) }));
  }, [quantities]);

  const prepResult = useMemo(
    () => calculatePrepList(selectedPlanItems),
    [selectedPlanItems]
  );

  const visibleRecipes = useMemo(() => {
    const base = filterRecipes({
      categoryId: categoryFilter,
      query: searchQuery,
    });
    if (!onlySelected) return base;
    return base.filter((recipe) => (quantities[recipe.productId] ?? 0) > 0);
  }, [categoryFilter, searchQuery, onlySelected, quantities]);

  const setProductQuantity = (productId: string, nextQty: number) => {
    const safe = Number.isFinite(nextQty) ? Math.max(0, Math.min(999, Math.trunc(nextQty))) : 0;
    setQuantities((prev) => {
      if (safe === 0) {
        if (!(productId in prev)) return prev;
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: safe };
    });
  };

  const applyPreset = (preset: PrepPreset) => {
    const next: Record<string, number> = {};
    for (const item of preset.items) {
      if (recipesById.has(item.productId) && item.quantity > 0) {
        next[item.productId] = item.quantity;
      }
    }
    setQuantities(next);
    setOnlySelected(false);
  };

  const clearAll = () => {
    setQuantities({});
    setOnlySelected(false);
    setCopyFeedback('idle');
  };

  const handleCopyShoppingList = async () => {
    const text = formatPrepListForClipboard(prepResult);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopyFeedback('copied');
      setTimeout(() => setCopyFeedback('idle'), 2500);
    } catch {
      setCopyFeedback('error');
      setTimeout(() => setCopyFeedback('idle'), 3000);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-neutral-200 flex flex-col print:bg-white print:text-black">
      <RecipesNavbar subtitle="Calculadora Prep-List" />

      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 space-y-8 flex-1 print:py-4 print:space-y-5">
        {/* Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 print:border-b print:border-neutral-300 print:pb-3">
          <div className="space-y-2.5 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-mono uppercase tracking-wider bg-sky-500/10 text-sky-300 border border-sky-500/25 print:hidden">
              <span>🧮 Producción por Lote</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-light tracking-tight text-white print:text-black print:text-2xl">
              Calculadora de <span className="italic font-normal text-sky-300 print:text-black">Prep-List</span>
            </h1>
            <p className="text-sm text-neutral-400 leading-relaxed print:text-neutral-700">
              Define cuántos platos planeas vender hoy. Consolidamos ingredientes escalados en unidades compatibles, separamos medidas a ojo y listamos todas las masas, adobos y aderezos (incluyendo entradas y postres).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              disabled={prepResult.totalDishes === 0}
              onClick={handleCopyShoppingList}
              className="min-h-[42px] px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {copyFeedback === 'copied'
                ? '✓ Lista copiada'
                : copyFeedback === 'error'
                ? 'No se pudo copiar'
                : '📋 Copiar lista de compras'}
            </button>
            <button
              type="button"
              disabled={prepResult.totalDishes === 0}
              onClick={handlePrint}
              className="min-h-[42px] px-4 rounded-xl bg-[#111114] hover:bg-white/[0.06] border border-white/[0.12] text-neutral-200 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              🖨️ Imprimir
            </button>
            <button
              type="button"
              disabled={selectedPlanItems.length === 0}
              onClick={clearAll}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#111114] hover:bg-rose-500/15 border border-white/[0.1] hover:border-rose-500/40 text-neutral-400 hover:text-rose-200 text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Limpiar
            </button>
          </div>
        </header>

        {/* Presets + Dish Summary Strip */}
        <section className="rounded-2xl bg-[#111114] border border-white/[0.08] p-4 sm:p-5 space-y-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 mr-1">
                Presets rápidos:
              </span>
              {PREP_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  title={preset.description}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-sky-500/15 border border-white/[0.09] hover:border-sky-500/35 text-xs text-neutral-200 hover:text-sky-200 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-500/25 text-sky-300">
                {selectedPlanItems.length} recetas
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                {prepResult.totalDishes} platos totales
              </span>
            </div>
          </div>

          {/* Search & Category Filters */}
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500 text-sm pointer-events-none">
                🔎
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar plato por nombre o ingrediente..."
                aria-label="Buscar plato para lista de producción"
                className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[#09090b] border border-white/[0.1] text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-sky-500/60"
              />
            </div>

            <button
              type="button"
              onClick={() => setOnlySelected((prev) => !prev)}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-mono border transition-colors shrink-0 cursor-pointer ${
                onlySelected
                  ? 'bg-amber-500/20 border-amber-500/45 text-amber-200'
                  : 'bg-[#09090b] border-white/[0.1] text-neutral-400 hover:text-white'
              }`}
            >
              {onlySelected ? '✓ Solo seleccionados' : 'Ver solo seleccionados'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
                categoryFilter === 'ALL'
                  ? 'bg-sky-500/20 border-sky-500/45 text-sky-200'
                  : 'bg-white/[0.03] border-white/[0.08] text-neutral-400 hover:text-white'
              }`}
            >
              Todas ({ALL_RECIPES.length})
            </button>
            {RECIPE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 rounded-full text-xs border transition-colors flex items-center gap-1.5 cursor-pointer ${
                  categoryFilter === cat.id
                    ? 'bg-sky-500/20 border-sky-500/45 text-sky-200'
                    : 'bg-white/[0.03] border-white/[0.08] text-neutral-400 hover:text-white'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.name}</span>
              </button>
            ))}
          </div>

          {/* Quantity Picker Grid */}
          {visibleRecipes.length === 0 ? (
            <p className="text-xs text-neutral-500 text-center py-6">
              No hay platos que coincidan con el filtro actual.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[360px] overflow-y-auto pr-1">
              {visibleRecipes.map((recipe) => {
                const qty = quantities[recipe.productId] ?? 0;
                return (
                  <div
                    key={recipe.productId}
                    className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                      qty > 0
                        ? 'bg-sky-500/10 border-sky-500/40'
                        : 'bg-[#09090b] border-white/[0.07]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-white truncate">{recipe.title}</p>
                      <p className="text-[10px] font-mono text-neutral-500 truncate">
                        {recipe.categoryName}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setProductQuantity(recipe.productId, qty - 1)}
                        aria-label={`Disminuir ${recipe.title}`}
                        className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-neutral-200 text-sm font-mono flex items-center justify-center cursor-pointer"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={qty}
                        onChange={(e) => setProductQuantity(recipe.productId, Number(e.target.value))}
                        aria-label={`Cantidad de ${recipe.title}`}
                        className="w-12 h-7 rounded-lg bg-black/50 border border-white/[0.1] text-center text-xs font-mono text-white focus:outline-none focus:border-sky-500/60"
                      />
                      <button
                        type="button"
                        onClick={() => setProductQuantity(recipe.productId, qty + 1)}
                        aria-label={`Aumentar ${recipe.title}`}
                        className="w-7 h-7 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 text-sm font-mono flex items-center justify-center cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Printable Summary of Selected Dishes */}
        {selectedPlanItems.length > 0 && (
          <section className="rounded-2xl bg-[#111114] border border-white/[0.08] p-4 space-y-2 print:bg-white print:border-neutral-300">
            <h2 className="text-xs font-mono uppercase tracking-wider text-neutral-400 print:text-neutral-700">
              Lote Planificado ({prepResult.totalDishes} platos en {selectedPlanItems.length} referencias)
            </h2>
            <div className="flex flex-wrap gap-2">
              {selectedPlanItems.map((item) => {
                const recipe = recipesById.get(item.productId);
                return (
                  <span
                    key={item.productId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.09] text-xs text-white print:bg-neutral-100 print:border-neutral-300 print:text-black"
                  >
                    <span className="font-mono font-semibold text-sky-300 print:text-black">
                      {item.quantity}×
                    </span>
                    <span>{recipe?.title ?? item.productId}</span>
                    <button
                      type="button"
                      onClick={() => setProductQuantity(item.productId, 0)}
                      className="text-neutral-500 hover:text-rose-300 ml-0.5 print:hidden cursor-pointer"
                      aria-label={`Quitar ${recipe?.title ?? item.productId}`}
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          </section>
        )}

        {/* 3 Output Panels */}
        {prepResult.totalDishes === 0 ? (
          <section className="rounded-2xl bg-[#111114] border border-dashed border-white/[0.12] p-12 text-center space-y-3 print:hidden">
            <p className="text-3xl">🧮</p>
            <h2 className="text-base font-medium text-white">
              Selecciona tus platos para calcular la producción
            </h2>
            <p className="text-xs text-neutral-400 max-w-md mx-auto">
              Usa los botones <span className="font-mono text-sky-300">+</span> / <span className="font-mono text-sky-300">−</span> o carga un preset rápido como <span className="font-mono text-neutral-200">Turno Clásico (35)</span>.
            </p>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 print:grid-cols-1 print:gap-4">
            {/* Panel 1: Quantified Ingredients */}
            <section className="rounded-2xl bg-[#111114] border border-white/[0.08] p-5 space-y-4 print:bg-white print:border-neutral-300 print:p-4">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3 print:border-neutral-300">
                <div>
                  <h2 className="text-sm font-semibold text-white print:text-black">
                    1. Ingredientes Cuantificables
                  </h2>
                  <p className="text-[11px] text-neutral-400 font-mono print:text-neutral-600">
                    Unidades compatibles (g, ml, cda, cdta, taza, unidad)
                  </p>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 print:bg-neutral-100 print:text-black print:border-neutral-300">
                  {prepResult.quantifiedIngredients.length}
                </span>
              </div>

              {prepResult.quantifiedIngredients.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Sin ingredientes con medida numérica exacta.
                </p>
              ) : (
                <ul className="space-y-2 max-h-[540px] overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
                  {prepResult.quantifiedIngredients.map((item) => (
                    <li
                      key={item.key}
                      className="rounded-xl bg-[#09090b] border border-white/[0.06] px-3 py-2.5 print:bg-white print:border-neutral-200"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-white print:text-black">
                          {item.name}
                        </span>
                        <span className="text-xs font-mono font-semibold text-emerald-300 shrink-0 print:text-black">
                          {formatPrepAmount(item.totalAmount, item.unit)}
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-500 mt-1 line-clamp-2 print:text-neutral-600">
                        {item.sources.join(' · ')}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Panel 2: Unquantified / "A ojo / Al gusto" */}
            <section className="rounded-2xl bg-[#111114] border border-white/[0.08] p-5 space-y-4 print:bg-white print:border-neutral-300 print:p-4">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3 print:border-neutral-300">
                <div>
                  <h2 className="text-sm font-semibold text-white print:text-black">
                    2. A ojo / Al gusto
                  </h2>
                  <p className="text-[11px] text-neutral-400 font-mono print:text-neutral-600">
                    No cuantificables ni compuestos (cero NaN)
                  </p>
                </div>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 print:bg-neutral-100 print:text-black print:border-neutral-300">
                  {prepResult.unquantifiedIngredients.length}
                </span>
              </div>

              {prepResult.unquantifiedIngredients.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Todos los ingredientes seleccionados se pudieron cuantificar.
                </p>
              ) : (
                <ul className="space-y-2 max-h-[540px] overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
                  {prepResult.unquantifiedIngredients.map((item, idx) => (
                    <li
                      key={`${item.source}-${item.name}-${idx}`}
                      className="rounded-xl bg-[#09090b] border border-white/[0.06] px-3 py-2.5 print:bg-white print:border-neutral-200"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-white print:text-black">
                          {item.name}
                        </span>
                        <span className="text-[11px] font-mono text-amber-300 shrink-0 print:text-black">
                          {item.amount}
                        </span>
                      </div>
                      <p className="text-[10px] text-neutral-500 mt-1 print:text-neutral-600">
                        {item.quantity}× {item.source}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Panel 3: Bases Needed */}
            <section className="rounded-2xl bg-[#111114] border border-white/[0.08] p-5 space-y-4 print:bg-white print:border-neutral-300 print:p-4">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3 print:border-neutral-300">
                <div>
                  <h2 className="text-sm font-semibold text-white print:text-black">
                    3. Bases Necesarias
                  </h2>
                  <p className="text-[11px] text-neutral-400 font-mono print:text-neutral-600">
                    Masas, adobos y aderezos (incl. sin baseId)
                  </p>
                </div>
                <Link
                  href="/recipes/bases"
                  className="text-[11px] font-mono text-emerald-300 hover:text-emerald-200 underline print:hidden shrink-0"
                >
                  Ver bases →
                </Link>
              </div>

              {prepResult.bases.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  Los platos seleccionados no declaran masas, adobos ni aderezos adicionales.
                </p>
              ) : (
                <ul className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
                  {prepResult.bases.map((base) => {
                    const badge = KIND_BADGE[base.kind];
                    return (
                      <li
                        key={base.baseId}
                        className="rounded-xl bg-[#09090b] border border-white/[0.06] p-3 space-y-2 print:bg-white print:border-neutral-200"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span
                              className={`inline-block text-[10px] font-mono px-1.5 py-0.5 rounded border mb-1 print:bg-neutral-100 print:text-black print:border-neutral-300 ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            <h3 className="text-xs font-semibold text-white leading-snug print:text-black">
                              <Link
                                href="/recipes/bases"
                                className="hover:text-emerald-300 transition-colors print:text-black"
                              >
                                {base.name}
                              </Link>
                            </h3>
                          </div>
                          <span className="text-[11px] font-mono font-semibold text-sky-300 shrink-0 print:text-black">
                            {base.totalPlatesUsing} platos
                          </span>
                        </div>

                        <p className="text-[11px] font-mono text-neutral-300 print:text-neutral-700">
                          {base.quantifiedTotals.length > 0
                            ? base.quantifiedTotals
                                .map((t) => formatPrepAmount(t.totalAmount, t.unit))
                                .join(' + ') +
                              (base.hasUnquantifiedUses ? ' + usos sin medida exacta' : '')
                            : '1 uso por plato (ver receta en Salsas & Bases)'}
                        </p>

                        <div className="text-[10px] text-neutral-500 pt-1 border-t border-white/[0.05] print:text-neutral-600 print:border-neutral-200">
                          {base.dishes
                            .map((d) => `${d.quantity}× ${d.title}`)
                            .join(' · ')}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
