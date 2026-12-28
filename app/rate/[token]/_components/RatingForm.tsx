'use client';

import React, { useState } from 'react';
import {
  MAX_RATING_COMMENT_LENGTH,
  RATING_TAGS,
  type RatingOrderItemDTO,
  type RatingTag,
} from '@/lib/ratings/ratings';

interface RatingFormProps {
  token: string;
  orderNumber: number;
  customerName: string | null;
  items: RatingOrderItemDTO[];
  onSubmitted: () => void;
}

interface ItemDraft {
  stars: number;
  tags: RatingTag[];
  comment: string;
}

function StarPicker({
  value,
  onChange,
  label,
  size = 'lg',
}: {
  value: number;
  onChange: (stars: number) => void;
  label: string;
  size?: 'lg' | 'md';
}) {
  const starClass = size === 'lg' ? 'w-12 h-12 text-3xl' : 'w-10 h-10 text-2xl';
  return (
    <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} estrella${star === 1 ? '' : 's'}`}
            onClick={() => onChange(star)}
            className={`${starClass} rounded-xl border transition-all flex items-center justify-center cursor-pointer ${
              active
                ? 'bg-amber-500/20 border-amber-400/60 text-amber-300 scale-[1.03]'
                : 'bg-[#09090b] border-white/[0.1] text-neutral-600 hover:text-amber-200 hover:border-amber-500/30'
            }`}
          >
            ★
          </button>
        );
      })}
    </div>
  );
}

export function RatingForm({
  token,
  orderNumber,
  customerName,
  items,
  onSubmitted,
}: RatingFormProps) {
  const [orderStars, setOrderStars] = useState<number>(0);
  const [orderComment, setOrderComment] = useState('');
  const [itemDrafts, setItemDrafts] = useState<Record<string, ItemDraft>>(() => {
    const initial: Record<string, ItemDraft> = {};
    for (const item of items) {
      initial[item.orderItemId] = { stars: 0, tags: [], comment: '' };
    }
    return initial;
  });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updateItemStars = (orderItemId: string, stars: number) => {
    setItemDrafts((prev) => ({
      ...prev,
      [orderItemId]: {
        ...(prev[orderItemId] ?? { stars: 0, tags: [], comment: '' }),
        stars,
      },
    }));
  };

  const toggleItemTag = (orderItemId: string, tag: RatingTag) => {
    setItemDrafts((prev) => {
      const current = prev[orderItemId] ?? { stars: 0, tags: [], comment: '' };
      const exists = current.tags.includes(tag);
      const nextTags = exists
        ? current.tags.filter((t) => t !== tag)
        : [...current.tags, tag];
      return {
        ...prev,
        [orderItemId]: { ...current, tags: nextTags },
      };
    });
  };

  const updateItemComment = (orderItemId: string, comment: string) => {
    setItemDrafts((prev) => ({
      ...prev,
      [orderItemId]: {
        ...(prev[orderItemId] ?? { stars: 0, tags: [], comment: '' }),
        comment,
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (orderStars < 1 || orderStars > 5) {
      setErrorMsg('Por favor califica tu experiencia general de 1 a 5 estrellas.');
      return;
    }

    const ratedItems = Object.entries(itemDrafts)
      .filter(([, draft]) => draft.stars >= 1 && draft.stars <= 5)
      .map(([orderItemId, draft]) => ({
        orderItemId,
        stars: draft.stars,
        tags: draft.tags,
        comment: draft.comment.trim() || undefined,
      }));

    setSubmitting(true);
    try {
      const res = await fetch(`/api/rate/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderStars,
          orderComment: orderComment.trim() || undefined,
          items: ratedItems,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'No se pudo enviar tu calificación.');
      }
      onSubmitted();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al enviar calificación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Overall Experience */}
      <section className="rounded-2xl bg-[#131316] border border-amber-500/25 p-5 space-y-4">
        <div className="space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
            Pedido #{orderNumber}
            {customerName ? ` · ${customerName}` : ''}
          </p>
          <h2 className="text-lg font-semibold text-white">
            ¿Cómo estuvo tu experiencia general?
          </h2>
          <p className="text-xs text-neutral-400">
            Tu opinión llega directo a cocina para mejorar cada receta.
          </p>
        </div>

        <StarPicker
          value={orderStars}
          onChange={setOrderStars}
          label="Calificación general del pedido"
          size="lg"
        />

        <div className="space-y-1">
          <textarea
            value={orderComment}
            onChange={(e) => setOrderComment(e.target.value)}
            maxLength={MAX_RATING_COMMENT_LENGTH}
            rows={2}
            placeholder="Comentario general opcional (atención, empaque, rapidez)..."
            className="w-full rounded-xl bg-[#09090b] border border-white/[0.1] px-3.5 py-2.5 text-sm text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-500/60"
          />
          <p className="text-[10px] font-mono text-neutral-500 text-right">
            {orderComment.length}/{MAX_RATING_COMMENT_LENGTH}
          </p>
        </div>
      </section>

      {/* Per-Dish Cards */}
      {items.length > 0 && (
        <section className="space-y-3">
          <div className="px-1">
            <h3 className="text-sm font-semibold text-white">
              Califica tus platos (opcional)
            </h3>
            <p className="text-xs text-neutral-400">
              Toca las estrellas y elige etiquetas rápidas en cada plato que probaste.
            </p>
          </div>

          {items.map((item) => {
            const draft = itemDrafts[item.orderItemId] ?? { stars: 0, tags: [], comment: '' };
            return (
              <div
                key={item.orderItemId}
                className="rounded-2xl bg-[#131316] border border-white/[0.08] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white leading-snug">
                      {item.quantity}× {item.productName}
                    </p>
                    {item.isComboChild && (
                      <span className="inline-block mt-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25">
                        Parte de Combo Criollo
                      </span>
                    )}
                  </div>
                  {draft.stars > 0 && (
                    <span className="text-xs font-mono text-amber-300 shrink-0">
                      {draft.stars}/5 ★
                    </span>
                  )}
                </div>

                <StarPicker
                  value={draft.stars}
                  onChange={(stars) => updateItemStars(item.orderItemId, stars)}
                  label={`Calificación de ${item.productName}`}
                  size="md"
                />

                {draft.stars > 0 && (
                  <>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {RATING_TAGS.map((tag) => {
                        const selected = draft.tags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleItemTag(item.orderItemId, tag)}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                                : 'bg-white/[0.03] border-white/[0.1] text-neutral-400 hover:text-white'
                            }`}
                          >
                            {tag}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      value={draft.comment}
                      onChange={(e) => updateItemComment(item.orderItemId, e.target.value)}
                      maxLength={MAX_RATING_COMMENT_LENGTH}
                      placeholder="Nota corta sobre este plato (opcional)..."
                      className="w-full rounded-xl bg-[#09090b] border border-white/[0.09] px-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-amber-500/60"
                    />
                  </>
                )}
              </div>
            );
          })}
        </section>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || orderStars === 0}
        className="w-full min-h-[52px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
      >
        {submitting ? 'Enviando calificación...' : 'Enviar calificación ★'}
      </button>
    </form>
  );
}
