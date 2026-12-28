'use client';

import React from 'react';
import { MIN_RATING_VOTES, type RatingsSummary } from '@/lib/ratings/ratings';

interface AdminRatingsPanelProps {
  ratings: RatingsSummary | null;
  loading: boolean;
}

export function AdminRatingsPanel({ ratings, loading }: AdminRatingsPanelProps) {
  const safe: RatingsSummary = ratings ?? {
    avgOrderStars: null,
    responseCount: 0,
    responseRate: 0,
    topRated: [],
    lowRatedAlerts: [],
    recentFeedback: [],
  };

  return (
    <section className="space-y-4" aria-label="Ranking y alertas de satisfacción">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white tracking-tight">
            Satisfacción & Ranking 1–5★
          </h2>
          <p className="text-xs text-neutral-400 font-mono">
            Solo encuestas verificadas post-entrega (ranking y alertas con ≥ {MIN_RATING_VOTES} votos)
          </p>
        </div>
        {loading && (
          <span className="text-[11px] font-mono text-amber-400 animate-pulse">
            Actualizando reseñas...
          </span>
        )}
      </div>

      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex items-center justify-between">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400 block">
              Promedio General
            </span>
            <span className="text-2xl font-bold font-mono text-amber-300 mt-1 block">
              {safe.avgOrderStars !== null ? `★ ${safe.avgOrderStars.toFixed(1)}` : '—'}
            </span>
          </div>
          <span className="text-3xl opacity-80">⭐</span>
        </div>

        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex items-center justify-between">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400 block">
              Encuestas Respondidas
            </span>
            <span className="text-2xl font-bold font-mono text-white mt-1 block">
              {safe.responseCount}
            </span>
          </div>
          <span className="text-3xl opacity-80">📝</span>
        </div>

        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 flex items-center justify-between">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-neutral-400 block">
              Tasa de Respuesta
            </span>
            <span className="text-2xl font-bold font-mono text-emerald-400 mt-1 block">
              {safe.responseRate.toFixed(1)}%
            </span>
          </div>
          <span className="text-3xl opacity-80">📊</span>
        </div>
      </div>

      {/* Top 5 + Low Rated Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <span>🏆</span>
            <span>Top 5 Mejor Calificados</span>
          </h3>
          {safe.topRated.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Aún no hay platos con al menos {MIN_RATING_VOTES} votos en esta fecha.
            </p>
          ) : (
            <ul className="space-y-2">
              {safe.topRated.map((item, idx) => (
                <li
                  key={item.product_id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.02] border border-white/[0.06] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      #{idx + 1}
                    </span>
                    <span className="text-xs font-medium text-white truncate">
                      {item.product_name}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-amber-300 shrink-0">
                    ★ {item.avg_rating.toFixed(1)} ({item.rating_count})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl bg-[#131316] border border-rose-500/20 p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <span>🚨</span>
            <span>Alertas de Receta (&lt; 3.5★)</span>
          </h3>
          {safe.lowRatedAlerts.length === 0 ? (
            <p className="text-xs text-emerald-400/90">
              Sin alertas críticas de sabor o temperatura en esta fecha.
            </p>
          ) : (
            <ul className="space-y-2">
              {safe.lowRatedAlerts.map((item) => (
                <li
                  key={item.product_id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-rose-950/25 border border-rose-500/30 px-3 py-2"
                >
                  <span className="text-xs font-medium text-rose-100 truncate">
                    {item.product_name}
                  </span>
                  <span className="text-xs font-mono text-rose-300 shrink-0">
                    ★ {item.avg_rating.toFixed(1)} ({item.rating_count})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Recent Feedback Feed */}
      <div className="rounded-2xl bg-[#131316] border border-white/[0.07] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <span>💬</span>
          <span>Comentarios y Etiquetas Recientes</span>
        </h3>
        {safe.recentFeedback.length === 0 ? (
          <p className="text-xs text-neutral-500">
            Todavía no hay comentarios de platos en esta fecha.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {safe.recentFeedback.map((entry, idx) => (
              <div
                key={`${entry.order_id}-${entry.product_id ?? idx}-${idx}`}
                className="rounded-xl bg-[#0b0b0e] border border-white/[0.06] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white truncate">
                    #{entry.order_number} · {entry.product_name || 'Pedido'}
                  </span>
                  <span
                    className={`font-mono shrink-0 ${
                      entry.stars >= 4
                        ? 'text-emerald-300'
                        : entry.stars === 3
                        ? 'text-amber-300'
                        : 'text-rose-300'
                    }`}
                  >
                    ★ {entry.stars}/5
                  </span>
                </div>
                {entry.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {entry.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.1] text-neutral-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {entry.comment && (
                  <p className="text-xs text-neutral-300 leading-snug">
                    “{entry.comment}”
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
