'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import Link from 'next/link';
import { RecipeGuide } from '@/types/recipes';
import {
  RecipeDrawerTarget,
  buildRecipeDrawerViewModel,
} from '@/lib/kitchen/recipeDrawer';

export interface RecipeQuickDrawerProps {
  target: RecipeDrawerTarget | null;
  onClose: () => void;
}

const BASE_KIND_LABEL: Record<string, { label: string; style: string }> = {
  masa: { label: 'Masa', style: 'bg-orange-500/15 text-orange-300 border-orange-500/30' },
  adobo: { label: 'Adobo', style: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  aderezo: { label: 'Salsa / Aderezo', style: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
};

/**
 * Side drawer opened directly from any dish in /kitchen without closing the SSE stream.
 * Surfaces ticket exclusions/notes at the top, followed by ingredients, bases, visual-cue steps, and plating.
 */
export function RecipeQuickDrawer({ target, onClose }: RecipeQuickDrawerProps) {
  const [recipe, setRecipe] = useState<RecipeGuide | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const cacheRef = useRef<Map<string, RecipeGuide>>(new Map());

  useEffect(() => {
    if (!target) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  useEffect(() => {
    if (!target) {
      setRecipe(null);
      setError(null);
      setLoading(false);
      return;
    }

    const cached = cacheRef.current.get(target.productId);
    if (cached && reloadNonce === 0) {
      setRecipe(cached);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetch(`/api/recipes/${encodeURIComponent(target.productId)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success || !json?.recipe) {
          throw new Error(json?.error || 'No se encontró la receta para este plato');
        }
        cacheRef.current.set(target.productId, json.recipe);
        setRecipe(json.recipe);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message = err instanceof Error ? err.message : 'Error cargando receta';
        setRecipe(null);
        setError(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [target, reloadNonce]);

  const viewModel = useMemo(
    () => (recipe && target ? buildRecipeDrawerViewModel(recipe, target) : null),
    [recipe, target]
  );

  if (!target) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
      <div
        className="absolute inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-12">
        <div className="w-screen max-w-lg sm:max-w-xl bg-[#0e0e12] border-l border-white/10 shadow-2xl flex flex-col">
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/[0.08] bg-[#131318] flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                  Ticket #{target.orderNumber}
                </span>
                {target.customerName && (
                  <span className="text-neutral-300 truncate">{target.customerName}</span>
                )}
                <span className="px-2 py-0.5 rounded bg-white/[0.06] text-neutral-200 font-bold">
                  {target.quantity}x
                </span>
              </div>
              <h2 className="text-base font-bold text-white mt-1.5 leading-snug">
                📖 {recipe?.title ?? target.productName}
              </h2>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <Link
                href={`/recipes/${target.productId}`}
                className="text-[11px] font-mono font-semibold text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1.5 rounded-lg border border-emerald-500/30 transition-colors whitespace-nowrap"
              >
                Abrir manual completo ↗
              </Link>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar receta rápida"
                className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-300 hover:text-white flex items-center justify-center font-bold text-sm transition-colors"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
            {/* CRITICAL TICKET ALERTS AT THE VERY TOP */}
            {(target.without.length > 0 || target.notes || target.extras.length > 0) && (
              <div className="space-y-2.5">
                {target.without.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-red-950/55 border-2 border-red-500/60 space-y-2">
                    <div className="text-[11px] font-mono font-black uppercase tracking-wider text-red-300 flex items-center gap-1.5">
                      <span>🚫</span>
                      <span>ATENCIÓN COCINA — QUITAR DEL PLATO:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {target.without.map((ex) => (
                        <span
                          key={ex}
                          className="text-xs font-mono font-black px-2.5 py-1 rounded-lg bg-red-500/25 text-red-100 border border-red-400/50 uppercase"
                        >
                          ✕ {ex}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {target.notes && (
                  <div className="p-3.5 rounded-xl bg-amber-950/50 border-2 border-amber-500/55 space-y-1">
                    <div className="text-[11px] font-mono font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <span>📝</span>
                      <span>NOTA DEL CLIENTE EN TICKET #{target.orderNumber}:</span>
                    </div>
                    <p className="text-sm font-mono text-amber-100 font-semibold leading-snug">
                      {target.notes}
                    </p>
                  </div>
                )}

                {target.extras.length > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-1.5">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                      ✨ EXTRAS SOLICITADOS:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {target.extras.map((extra) => (
                        <span
                          key={extra.id}
                          className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                        >
                          + {extra.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {loading && (
              <div className="py-12 text-center text-xs font-mono text-neutral-400">
                Cargando guía de preparación...
              </div>
            )}

            {error && !loading && (
              <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/40 text-red-200 text-xs space-y-2.5">
                <p className="font-mono">⚠️ {error}</p>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-100 font-mono text-[11px]"
                >
                  Reintentar
                </button>
              </div>
            )}

            {recipe && viewModel && !loading && (
              <>
                {/* Dish Photo + Quick Facts */}
                <div className="flex gap-4 items-start bg-[#14141a] border border-white/[0.07] rounded-xl p-3">
                  <div className="w-24 h-20 rounded-lg overflow-hidden bg-[#1b1b24] border border-white/[0.08] flex-shrink-0">
                    <img
                      src={recipe.imageUrl}
                      alt={recipe.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs text-neutral-300 leading-snug">{recipe.subtitle}</p>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        ⏱ {recipe.totalMinutes} min
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/[0.06] text-neutral-300 border border-white/[0.08]">
                        {recipe.difficulty}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/[0.06] text-neutral-300 border border-white/[0.08]">
                        {recipe.categoryName}
                      </span>
                    </div>
                  </div>
                </div>

                {recipe.safetyNote && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                    <strong className="font-mono text-[10px] uppercase tracking-wider block text-amber-300 mb-0.5">
                      🛡️ Seguridad / Punto Crítico
                    </strong>
                    {recipe.safetyNote}
                  </div>
                )}

                {/* Critical Ingredients */}
                <section className="space-y-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300 flex items-center justify-between">
                    <span>🧂 Ingredientes Clave ({viewModel.ingredients.length})</span>
                    {target.quantity > 1 && (
                      <span className="text-amber-400">Pedido: {target.quantity} porciones</span>
                    )}
                  </h3>
                  <ul className="space-y-1.5 bg-[#14141a] border border-white/[0.07] rounded-xl p-3">
                    {viewModel.ingredients.map((ing, idx) => (
                      <li
                        key={`${ing.name}-${idx}`}
                        className={`text-xs flex items-start justify-between gap-3 py-1 border-b border-white/[0.04] last:border-b-0 ${
                          ing.flaggedByExclusion
                            ? 'text-red-300 bg-red-500/10 px-2 rounded-lg line-through'
                            : 'text-neutral-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="font-medium">{ing.name}</span>
                          {ing.prepNote && (
                            <span className="text-[11px] text-neutral-400 block">
                              {ing.prepNote}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {ing.flaggedByExclusion && (
                            <span className="text-[9px] font-mono font-black px-1.5 py-0.5 rounded bg-red-500/25 text-red-200 no-underline">
                              OMITIR
                            </span>
                          )}
                          <span className="font-mono text-[11px] text-amber-300 whitespace-nowrap">
                            {ing.amount}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>

                {/* Salsas, Adobos & Masas */}
                {viewModel.bases.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300">
                        🥣 Salsas, Adobos y Masas ({viewModel.bases.length})
                      </h3>
                      <Link
                        href="/recipes/bases"
                        className="text-[11px] font-mono text-emerald-400 hover:text-emerald-300 hover:underline"
                      >
                        Ver todas las bases ↗
                      </Link>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {viewModel.bases.map((base) => {
                        const meta = BASE_KIND_LABEL[base.kind] ?? {
                          label: base.kind,
                          style: 'bg-white/[0.06] text-neutral-300 border-white/[0.1]',
                        };
                        return (
                          <Link
                            key={base.id}
                            href={base.href}
                            className="p-2.5 rounded-xl bg-[#14141a] hover:bg-[#1a1a24] border border-white/[0.08] hover:border-emerald-500/40 transition-colors flex flex-col justify-between gap-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${meta.style}`}
                              >
                                {meta.label}
                              </span>
                              <span className="text-[10px] font-mono text-neutral-500">↗</span>
                            </div>
                            <span className="text-xs font-semibold text-white leading-snug">
                              {base.name}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Cooking Steps with Visual Cues */}
                <section className="space-y-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300">
                    🔥 Pasos de Cocción ({viewModel.steps.length})
                  </h3>
                  <div className="space-y-2.5">
                    {viewModel.steps.map((step) => (
                      <div
                        key={step.stepNumber}
                        className="p-3 rounded-xl bg-[#14141a] border border-white/[0.07] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">
                            <span className="text-amber-400 font-mono mr-1.5">
                              {step.stepNumber}.
                            </span>
                            {step.title}
                          </span>
                          <div className="flex items-center gap-1.5 text-[10px] font-mono text-neutral-400 flex-shrink-0">
                            {step.heat && <span>{step.heat}</span>}
                            {step.targetTempC && <span>• {step.targetTempC}°C</span>}
                            {step.durationMinutes > 0 && <span>• {step.durationMinutes}m</span>}
                          </div>
                        </div>
                        <p className="text-xs text-neutral-300 leading-relaxed">
                          {step.instruction}
                        </p>
                        <div className="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                          👁️ Señal visual: {step.visualCue}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Plating Layers */}
                <section className="space-y-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-neutral-300">
                    🍽️ Emplatado por Capas
                  </h3>
                  <div className="p-3 rounded-xl bg-[#14141a] border border-white/[0.07] space-y-2">
                    <ol className="space-y-1.5">
                      {viewModel.platingLayers.map((layer) => (
                        <li key={layer.order} className="text-xs flex items-start gap-2">
                          <span className="w-5 h-5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-mono text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                            {layer.order}
                          </span>
                          <div>
                            <span className="font-semibold text-white">{layer.element}</span>
                            <span className="text-neutral-400"> — {layer.placement}</span>
                            {layer.visualNote && (
                              <span className="block text-[11px] text-neutral-400">
                                {layer.visualNote}
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                    <p className="text-[11px] text-amber-200/90 pt-2 border-t border-white/[0.06]">
                      {recipe.platingSummary}
                    </p>
                  </div>
                </section>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#131318] flex items-center justify-between gap-3">
            <Link
              href={`/recipes/${target.productId}`}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 font-mono font-bold text-xs text-center transition-colors"
            >
              Abrir manual completo ↗
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-200 font-mono text-xs transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
