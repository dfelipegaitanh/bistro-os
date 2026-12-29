'use client';

import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { OrderStatus, OrderSummary } from '@/types/domain';
import {
  READY_HIGHLIGHT_MS,
  didTransitionToReady,
  partitionBoardOrders,
} from '@/lib/board/boardState';
import {
  applyOrderCreatedEvent,
  applyOrderStatusChangedEvent,
  isActiveOrderStatus,
} from '@/lib/kitchen/orderLifecycle';
import {
  DEFAULT_SSE_RECONNECT_MS,
  createRealtimeSubscription,
} from '@/lib/utils/realtimeClient';
import { playOrderChime, unlockAudioContext } from '@/lib/utils/audio';
import { wakeLockManager } from '@/lib/utils/wakeLock';
import { BoardColumn } from './_components/BoardColumn';

function formatBoardClock(date: Date): string {
  return date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Public high-contrast TV turn board showing Preparing vs Ready-for-Pickup orders in real time. */
export default function PublicBoardPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const [clockText, setClockText] = useState<string>('');

  const ordersRef = useRef<OrderSummary[]>(orders);
  ordersRef.current = orders;

  const soundEnabledRef = useRef<boolean>(false);
  soundEnabledRef.current = soundEnabled;

  const highlightTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const triggerReadyHighlight = useCallback((orderId: string) => {
    const existingTimer = highlightTimersRef.current.get(orderId);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    setHighlightedIds((prev) => {
      const next = new Set(prev);
      next.add(orderId);
      return next;
    });

    const timer = setTimeout(() => {
      highlightTimersRef.current.delete(orderId);
      setHighlightedIds((prev) => {
        if (!prev.has(orderId)) return prev;
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }, READY_HIGHLIGHT_MS);

    highlightTimersRef.current.set(orderId, timer);
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/orders', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        setOrders(data.orders);
      }
    } catch (err) {
      console.error('Error fetching board orders:', err);
    }
  }, []);

  // Clock updater
  useEffect(() => {
    setClockText(formatBoardClock(new Date()));
    const interval = setInterval(() => {
      setClockText(formatBoardClock(new Date()));
    }, 15000);
    return () => clearInterval(interval);
  }, []);

  // Screen Wake Lock to keep TV/tablet awake during service
  useEffect(() => {
    if (wakeLockManager.isSupported()) {
      wakeLockManager.request();
    }

    const onGesture = () => {
      if (wakeLockManager.isSupported() && !wakeLockManager.isActive()) {
        wakeLockManager.request();
      }
    };
    window.addEventListener('pointerdown', onGesture, { once: true });

    return () => {
      window.removeEventListener('pointerdown', onGesture);
      wakeLockManager.release();
    };
  }, []);

  // Cleanup highlight timers on unmount
  useEffect(() => {
    const timersMap = highlightTimersRef.current;
    return () => {
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
    };
  }, []);

  // Hydrate + subscribe to SSE with automatic reconnect resync
  useEffect(() => {
    fetchOrders();

    const subscription = createRealtimeSubscription({
      url: '/api/realtime',
      reconnectDelayMs: DEFAULT_SSE_RECONNECT_MS,
      onOpen: ({ isReconnect }) => {
        setConnected(true);
        if (isReconnect) {
          fetchOrders();
        }
      },
      onError: () => {
        setConnected(false);
      },
      listeners: {
        ORDER_CREATED: (e: MessageEvent) => {
          try {
            const payload = JSON.parse(e.data);
            const newOrder: OrderSummary | undefined = payload?.order;
            if (newOrder) {
              setOrders((prev) => applyOrderCreatedEvent(prev, newOrder));
            }
          } catch (err) {
            console.error('Error parsing ORDER_CREATED on /board:', err);
          }
        },
        ORDER_STATUS_CHANGED: (e: MessageEvent) => {
          try {
            const payload = JSON.parse(e.data);
            const statusPayload = {
              order_id: payload.order_id as string,
              old_status: payload.old_status as OrderStatus | undefined,
              new_status: payload.new_status as OrderStatus,
              updated_at: payload.updated_at as string | undefined,
              order: payload.order as OrderSummary | undefined,
            };

            if (didTransitionToReady(ordersRef.current, statusPayload)) {
              triggerReadyHighlight(statusPayload.order_id);
              if (soundEnabledRef.current) {
                playOrderChime();
              }
            }

            const missingActiveOrder =
              isActiveOrderStatus(statusPayload.new_status) &&
              !statusPayload.order &&
              !ordersRef.current.some((o) => o.id === statusPayload.order_id);

            setOrders((prev) => applyOrderStatusChangedEvent(prev, statusPayload).orders);

            if (missingActiveOrder) {
              fetchOrders();
            }
          } catch (err) {
            console.error('Error parsing ORDER_STATUS_CHANGED on /board:', err);
          }
        },
      },
    });

    const onFocus = () => fetchOrders();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchOrders();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      subscription.close();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchOrders, triggerReadyHighlight]);

  const handleToggleSound = useCallback(async () => {
    if (soundEnabledRef.current) {
      setSoundEnabled(false);
      soundEnabledRef.current = false;
      return;
    }
    const unlocked = await unlockAudioContext();
    setSoundEnabled(unlocked);
    soundEnabledRef.current = unlocked;
    if (unlocked) {
      playOrderChime();
    }
  }, []);

  const { preparing, ready } = useMemo(() => partitionBoardOrders(orders), [orders]);

  return (
    <div className="min-h-screen bg-[#070709] text-white flex flex-col font-sans select-none">
      {/* Minimal High-Contrast TV Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#0c0c10]/95 px-6 md:px-10 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 font-serif font-bold text-xl hover:bg-amber-500/25 transition-colors"
            title="Volver al inicio"
          >
            B
          </Link>
          <div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-white">
              Bistro OS — Turnos en Vivo
            </h1>
            <p className="text-xs md:text-sm text-neutral-400">
              Sigue tu número de turno para recoger tu pedido en mostrador
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {clockText && (
            <span className="hidden sm:inline-block text-lg md:text-xl font-mono font-bold text-neutral-300 px-3 py-1 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              {clockText}
            </span>
          )}

          <button
            type="button"
            onClick={handleToggleSound}
            title="Activar o silenciar timbre cuando un turno pasa a Listo"
            className={`px-3 py-1.5 rounded-xl text-xs font-mono border transition-all flex items-center gap-1.5 ${
              soundEnabled
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                : 'bg-white/[0.03] text-neutral-400 hover:text-white border-white/[0.08]'
            }`}
          >
            <span>{soundEnabled ? '🔔' : '🔕'}</span>
            <span className="hidden sm:inline">{soundEnabled ? 'Timbre ON' : 'Timbre OFF'}</span>
          </button>

          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-mono ${
              connected
                ? 'bg-white/[0.03] border-white/[0.08] text-neutral-300'
                : 'bg-red-950/40 border-red-500/40 text-red-300'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                connected
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                  : 'bg-red-500 animate-pulse'
              }`}
            />
            <span>{connected ? 'En vivo' : 'Reconectando...'}</span>
          </div>
        </div>
      </header>

      {/* Two-Column TV Turn Board */}
      <main className="flex-1 p-6 md:p-8 max-w-[1600px] w-full mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
        <BoardColumn
          variant="preparing"
          title="Preparando"
          subtitle="Tu pedido está en cocina — te llamaremos pronto"
          tickets={preparing}
          emptyMessage="Sin pedidos en preparación"
        />

        <BoardColumn
          variant="ready"
          title="¡Listo para recoger!"
          subtitle="Pasa por el mostrador con tu número de turno"
          tickets={ready}
          highlightedIds={highlightedIds}
          emptyMessage="Esperando próximos turnos listos"
        />
      </main>
    </div>
  );
}
