'use client';

import React from 'react';
import { PublicBoardTicket } from '@/lib/board/boardState';

export interface BoardColumnProps {
  title: string;
  subtitle: string;
  variant: 'preparing' | 'ready';
  tickets: PublicBoardTicket[];
  highlightedIds?: ReadonlySet<string>;
  emptyMessage: string;
}

/** High-contrast TV queue column legible from 4-5 meters with zero admin controls or pricing. */
export function BoardColumn({
  title,
  subtitle,
  variant,
  tickets,
  highlightedIds,
  emptyMessage,
}: BoardColumnProps) {
  const isReady = variant === 'ready';

  return (
    <section
      className={`rounded-3xl border p-6 md:p-7 flex flex-col min-h-[540px] ${
        isReady
          ? 'bg-emerald-950/25 border-emerald-500/35 shadow-[0_0_60px_rgba(16,185,129,0.08)]'
          : 'bg-[#111116] border-amber-500/25'
      }`}
    >
      {/* Column Header */}
      <div
        className={`flex items-center justify-between pb-5 mb-6 border-b ${
          isReady ? 'border-emerald-500/25' : 'border-white/[0.08]'
        }`}
      >
        <div>
          <div className="flex items-center gap-3">
            <span
              className={`w-3.5 h-3.5 rounded-full ${
                isReady
                  ? 'bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.9)] animate-pulse'
                  : 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.7)]'
              }`}
            />
            <h2
              className={`text-2xl md:text-3xl font-black uppercase tracking-wider ${
                isReady ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {title}
            </h2>
          </div>
          <p className="text-xs md:text-sm text-neutral-400 mt-1">{subtitle}</p>
        </div>

        <span
          className={`text-xl md:text-2xl font-mono font-black px-4 py-1.5 rounded-2xl border ${
            isReady
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
              : 'bg-amber-500/15 text-amber-200 border-amber-400/30'
          }`}
        >
          {tickets.length}
        </span>
      </div>

      {/* Tickets Grid */}
      {tickets.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
          <span className="text-5xl mb-3 opacity-60">{isReady ? '✅' : '👨‍🍳'}</span>
          <p className="text-lg md:text-xl font-medium text-neutral-500">{emptyMessage}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
          {tickets.map((ticket) => {
            const isHighlighted = isReady && Boolean(highlightedIds?.has(ticket.id));
            return (
              <div
                key={ticket.id}
                className={`rounded-2xl p-5 md:p-6 border transition-all duration-300 flex flex-col justify-between gap-2 ${
                  isReady
                    ? isHighlighted
                      ? 'bg-emerald-500/25 border-emerald-300 ring-4 ring-emerald-400/45 shadow-[0_0_40px_rgba(52,211,153,0.35)] scale-[1.02] animate-pulse'
                      : 'bg-emerald-950/50 border-emerald-500/40 shadow-lg'
                    : 'bg-[#181820] border-white/[0.1]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`font-mono font-black tracking-tight leading-none ${
                      isReady
                        ? 'text-5xl md:text-6xl xl:text-7xl text-emerald-200'
                        : 'text-4xl md:text-5xl xl:text-6xl text-white'
                    }`}
                  >
                    #{ticket.order_number}
                  </span>

                  {isHighlighted ? (
                    <span className="text-[11px] font-mono font-black uppercase px-2.5 py-1 rounded-full bg-emerald-400 text-black tracking-wider">
                      ¡Listo!
                    </span>
                  ) : !isReady ? (
                    <span
                      className={`text-[11px] font-mono font-bold uppercase px-2.5 py-1 rounded-full border ${
                        ticket.status === 'IN_PREP'
                          ? 'bg-blue-500/15 text-blue-300 border-blue-400/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                      }`}
                    >
                      {ticket.status === 'IN_PREP' ? 'En fuego' : 'En cola'}
                    </span>
                  ) : null}
                </div>

                <div
                  className={`truncate font-bold tracking-tight ${
                    isReady
                      ? 'text-xl md:text-2xl text-white'
                      : 'text-lg md:text-xl text-neutral-300'
                  }`}
                >
                  {ticket.customer_name || `Turno #${ticket.order_number}`}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
