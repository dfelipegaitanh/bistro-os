'use client';

import React, { useMemo, useState } from 'react';
import type { Product } from '@/types/domain';

interface ProductCostsPanelProps {
  products: Product[];
  loading: boolean;
  focusProductId?: string | null;
  onCostUpdated: (id: string, nextCost: number | null) => void;
}

export function ProductCostsPanel({
  products,
  loading,
  focusProductId,
  onCostUpdated,
}: ProductCostsPanelProps) {
  const [search, setSearch] = useState(focusProductId || '');
  const [onlyPending, setOnlyPending] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorById, setErrorById] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyPending && p.unit_cost !== null && p.unit_cost !== undefined) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.category || p.category_id).toLowerCase().includes(q)
      );
    });
  }, [products, search, onlyPending]);

  const pendingCount = useMemo(
    () => products.filter((p) => p.unit_cost === null || p.unit_cost === undefined).length,
    [products]
  );

  const handleSave = async (product: Product) => {
    const raw = (drafts[product.id] ?? (product.unit_cost ?? '').toString()).trim();
    const nextUnitCost = raw === '' ? null : Number(raw.replace(',', '.'));

    if (nextUnitCost !== null && (!Number.isFinite(nextUnitCost) || nextUnitCost < 0)) {
      setErrorById((prev) => ({ ...prev, [product.id]: 'Costo inválido (>= 0 o vacío)' }));
      return;
    }

    setSavingId(product.id);
    setErrorById((prev) => {
      const next = { ...prev };
      delete next[product.id];
      return next;
    });

    try {
      const res = await fetch(`/api/finance/costs/${encodeURIComponent(product.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unit_cost: nextUnitCost }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Error guardando costo');
      }
      onCostUpdated(product.id, data.product.unit_cost);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      setSavedId(product.id);
      setTimeout(() => setSavedId((prev) => (prev === product.id ? null : prev)), 2000);
    } catch (err: any) {
      setErrorById((prev) => ({ ...prev, [product.id]: err?.message || 'Error de red' }));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Costos Unitarios por Plato</h2>
          <p className="text-xs text-neutral-400">
            Editar <span className="font-mono text-amber-300">unit_cost</span> solo aplica a ventas futuras; las órdenes pasadas conservan su snapshot histórico.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOnlyPending((prev) => !prev)}
          className={`px-3 py-1.5 rounded-lg text-xs font-mono border cursor-pointer ${
            onlyPending
              ? 'bg-yellow-500/20 border-yellow-500/45 text-yellow-200'
              : 'bg-[#09090b] border-white/[0.1] text-neutral-300 hover:text-white'
          }`}
        >
          {onlyPending ? `✓ Solo pendientes (${pendingCount})` : `Filtrar solo pendientes (${pendingCount})`}
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar plato por nombre, categoría o ID..."
        className="w-full rounded-xl bg-[#09090b] border border-white/[0.1] px-4 py-2 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-500/60"
      />

      {loading && products.length === 0 ? (
        <p className="text-xs text-neutral-500 py-6 text-center">Cargando catálogo...</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[540px] overflow-y-auto pr-1">
          {filtered.map((product) => {
            const currentCost =
              product.unit_cost === null || product.unit_cost === undefined
                ? null
                : Number(product.unit_cost);
            const draftStr =
              drafts[product.id] !== undefined
                ? drafts[product.id]
                : currentCost !== null
                ? currentCost.toFixed(2)
                : '';
            const draftNum = draftStr.trim() === '' ? null : Number(draftStr.replace(',', '.'));
            const unitMargin =
              draftNum !== null && Number.isFinite(draftNum)
                ? product.base_price - draftNum
                : null;

            return (
              <div
                key={product.id}
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  currentCost === null
                    ? 'bg-yellow-950/10 border-yellow-500/30'
                    : 'bg-[#09090b] border-white/[0.07]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{product.name}</p>
                    <p className="text-[10px] font-mono text-neutral-500">
                      Precio: ${product.base_price.toFixed(2)} CAD
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                      unitMargin === null
                        ? 'bg-yellow-500/15 text-yellow-200'
                        : unitMargin >= 0
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {unitMargin === null ? 'Pendiente' : `Mg $${unitMargin.toFixed(2)}`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.10"
                    min="0"
                    value={draftStr}
                    placeholder="NULL (sin costo)"
                    onChange={(e) =>
                      setDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                    }
                    className="flex-1 rounded-lg bg-[#131316] border border-white/[0.1] px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-amber-500/60"
                  />
                  <button
                    type="button"
                    disabled={savingId === product.id}
                    onClick={() => handleSave(product)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {savingId === product.id ? '...' : savedId === product.id ? '✓' : 'Guardar'}
                  </button>
                </div>

                {errorById[product.id] && (
                  <p className="text-[10px] font-mono text-rose-300">{errorById[product.id]}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
