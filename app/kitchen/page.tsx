'use client';

import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { OrderItemDetail, OrderSummary, OrderStatus } from '@/types/domain';
import {
  isAudioUnlocked,
  playOrderChime,
  unlockAudioContext,
} from '@/lib/utils/audio';
import { wakeLockManager } from '@/lib/utils/wakeLock';
import {
  DEFAULT_SSE_RECONNECT_MS,
  createRealtimeSubscription,
} from '@/lib/utils/realtimeClient';
import {
  activateKdsMedia,
  deriveAudioStatus,
  deriveWakeLockStatus,
  getAudioBadgeLabel,
  getWakeLockBadgeLabel,
  toggleWakeLockState,
} from '@/lib/kitchen/kdsControls';
import { TicketTimer } from './_components/TicketTimer';

export default function KitchenPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [wakeLockSupported, setWakeLockSupported] = useState<boolean>(false);

  const soundEnabledRef = useRef<boolean>(true);
  soundEnabledRef.current = soundEnabled;

  const wakeLockDesiredRef = useRef<boolean>(true);

  // 1. Initial hydration & reconnect resync
  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/orders', { cache: 'no-store' });
      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        setOrders(data.orders);
      }
    } catch (err) {
      console.error('Error fetching kitchen orders:', err);
    }
  }, []);

  const handleActivateMedia = useCallback(async (playConfirmation = false) => {
    const result = await activateKdsMedia({
      unlockAudio: unlockAudioContext,
      wakeLockDesired: wakeLockDesiredRef.current,
      isWakeLockActive: () => wakeLockManager.isActive(),
      requestWakeLock: () => wakeLockManager.request(),
    });
    setAudioUnlocked(result.audioUnlocked);
    setWakeLockActive(result.wakeLockActive);
    if (playConfirmation && result.audioUnlocked && soundEnabledRef.current) {
      playOrderChime();
    }
  }, []);

  const handleToggleSound = useCallback(async () => {
    const nextEnabled = !soundEnabledRef.current;
    setSoundEnabled(nextEnabled);
    soundEnabledRef.current = nextEnabled;
    if (nextEnabled) {
      const unlocked = await unlockAudioContext();
      setAudioUnlocked(unlocked);
      if (unlocked) {
        playOrderChime();
      }
    }
  }, []);

  const handleToggleWakeLock = useCallback(async () => {
    const result = await toggleWakeLockState(wakeLockActive, wakeLockSupported, {
      request: () => wakeLockManager.request(),
      release: () => wakeLockManager.release(),
    });
    wakeLockDesiredRef.current = result.desired;
    setWakeLockActive(result.active);
  }, [wakeLockActive, wakeLockSupported]);

  // Wake Lock subscription + initial request + first-gesture audio/wakelock activation
  useEffect(() => {
    setAudioUnlocked(isAudioUnlocked());

    const unsubscribeWakeLock = wakeLockManager.subscribe((active, supported) => {
      setWakeLockActive(active);
      setWakeLockSupported(supported);
    });

    if (wakeLockManager.isSupported()) {
      wakeLockManager.request().then((acquired) => {
        setWakeLockActive(acquired);
      });
    }

    const onFirstGesture = () => {
      handleActivateMedia(false);
    };

    window.addEventListener('pointerdown', onFirstGesture, { once: true });
    window.addEventListener('keydown', onFirstGesture, { once: true });

    return () => {
      unsubscribeWakeLock();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      wakeLockManager.release();
    };
  }, [handleActivateMedia]);

  useEffect(() => {
    fetchOrders();

    // 2. Real-time SSE connection via shared auto-reconnecting client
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
            const newOrder: OrderSummary = payload.order;
            if (newOrder) {
              setOrders((prev) => {
                if (prev.some((o) => o.id === newOrder.id)) return prev;
                return [...prev, newOrder];
              });
              if (soundEnabledRef.current) {
                playOrderChime();
                setAudioUnlocked(isAudioUnlocked());
              }
            }
          } catch (err) {
            console.error('Error parsing ORDER_CREATED:', err);
          }
        },
        ORDER_STATUS_CHANGED: (e: MessageEvent) => {
          try {
            const payload = JSON.parse(e.data);
            const { order_id, new_status } = payload;
            setOrders((prev) => {
              if (new_status === 'SERVED' || new_status === 'CANCELLED') {
                return prev.filter((o) => o.id !== order_id);
              }
              return prev.map((o) => (o.id === order_id ? { ...o, status: new_status } : o));
            });
          } catch (err) {
            console.error('Error parsing ORDER_STATUS_CHANGED:', err);
          }
        },
      },
    });

    return () => {
      subscription.close();
    };
  }, [fetchOrders]);

  // Status transitions
  const advanceStatus = async (orderId: string, nextStatus: OrderStatus) => {
    try {
      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setOrders((prev) => {
          if (nextStatus === 'SERVED' || nextStatus === 'CANCELLED') {
            return prev.filter((o) => o.id !== orderId);
          }
          return prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o));
        });
      }
    } catch (err) {
      console.error('Error updating status:', err);
    }
  };

  const pendingOrders = orders.filter((o) => o.status === 'PENDING');
  const inPrepOrders = orders.filter((o) => o.status === 'IN_PREP');
  const readyOrders = orders.filter((o) => o.status === 'READY');

  const audioStatus = deriveAudioStatus(soundEnabled, audioUnlocked);
  const wakeLockStatus = deriveWakeLockStatus(wakeLockSupported, wakeLockActive);

  return (
    <div className="min-h-screen bg-[#09090b] text-neutral-100 flex flex-col font-sans select-none">
      {/* Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#0c0c0e]/95 backdrop-blur-xl px-6 py-4 sticky top-0 z-40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-serif font-bold text-lg hover:bg-amber-500/20 transition-all"
          >
            🍳
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-white tracking-tight">KDS Cocina & Despacho</h1>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                {orders.length} Activas
              </span>
            </div>
            <p className="text-xs text-neutral-400">Recepción de comandas en tiempo real vía Server-Sent Events</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {audioStatus === 'blocked' && (
            <button
              type="button"
              onClick={() => handleActivateMedia(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/40 transition-all flex items-center gap-1.5 animate-pulse"
              title="El navegador bloquea el sonido hasta tu primera interacción"
            >
              <span>🔇</span>
              <span>Activar audio y pantalla</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSound}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-all flex items-center gap-1.5 ${
              audioStatus === 'ready'
                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                : audioStatus === 'blocked'
                ? 'bg-amber-500/10 text-amber-200 border-amber-500/40'
                : 'bg-white/[0.04] text-neutral-500 border-white/[0.08]'
            }`}
          >
            <span>
              {audioStatus === 'ready' ? '🔔' : audioStatus === 'blocked' ? '⚠️' : '🔕'}{' '}
              {getAudioBadgeLabel(audioStatus)}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleWakeLock}
            disabled={!wakeLockSupported}
            title={
              wakeLockSupported
                ? 'Evita que la pantalla de cocina se apague durante el turno'
                : 'Screen Wake Lock no soportado en este navegador'
            }
            className={`px-3 py-1.5 rounded-lg text-xs font-mono border transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
              wakeLockStatus === 'on'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : wakeLockStatus === 'off'
                ? 'bg-white/[0.04] text-neutral-300 hover:text-white border-white/[0.12]'
                : 'bg-white/[0.03] text-neutral-500 border-white/[0.06]'
            }`}
          >
            <span>{wakeLockStatus === 'on' ? '☀️' : wakeLockStatus === 'off' ? '🌙' : '💤'}</span>
            <span>{getWakeLockBadgeLabel(wakeLockStatus)}</span>
          </button>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs font-mono text-neutral-300">
            <span
              className={`w-2 h-2 rounded-full ${
                connected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse' : 'bg-red-500'
              }`}
            />
            <span>{connected ? 'SSE En Vivo' : 'Reconectando...'}</span>
          </div>

          <Link
            href="/kiosk"
            className="text-xs font-mono text-neutral-400 hover:text-white px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] transition-all"
          >
            Abrir Kiosko →
          </Link>
        </div>
      </header>

      {/* 3-Column Kanban Board */}
      <main className="flex-1 p-6 grid grid-cols-1 md:grid-cols-3 gap-6 max-w-7xl mx-auto w-full">
        {/* Column 1: PENDING */}
        <section className="bg-[#101014] border border-amber-500/20 rounded-2xl p-4 flex flex-col min-h-[500px]">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.06] mb-4">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse"></span>
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300 font-mono">
                Nuevas Comandas
              </h2>
            </div>
            <span className="text-xs font-mono font-bold bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full">
              {pendingOrders.length}
            </span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto">
            {pendingOrders.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-neutral-600 text-xs font-mono">
                Sin pedidos en cola
              </div>
            ) : (
              pendingOrders.map((order) => (
                <OrderTicketCard
                  key={order.id}
                  order={order}
                  actionLabel="Comenzar Preparación"
                  actionColor="bg-amber-500 hover:bg-amber-400 text-black"
                  onAction={() => advanceStatus(order.id, 'IN_PREP')}
                />
              ))
            )}
          </div>
        </section>

        {/* Column 2: IN_PREP */}
        <section className="bg-[#101014] border border-blue-500/20 rounded-2xl p-4 flex flex-col min-h-[500px]">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.06] mb-4">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-400 animate-pulse"></span>
              <h2 className="text-sm font-bold uppercase tracking-wider text-blue-300 font-mono">
                En Preparación
              </h2>
            </div>
            <span className="text-xs font-mono font-bold bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded-full">
              {inPrepOrders.length}
            </span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto">
            {inPrepOrders.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-neutral-600 text-xs font-mono">
                Nada en fogones
              </div>
            ) : (
              inPrepOrders.map((order) => (
                <OrderTicketCard
                  key={order.id}
                  order={order}
                  actionLabel="Marcar Listo"
                  actionColor="bg-blue-500 hover:bg-blue-400 text-white"
                  onAction={() => advanceStatus(order.id, 'READY')}
                />
              ))
            )}
          </div>
        </section>

        {/* Column 3: READY */}
        <section className="bg-[#101014] border border-emerald-500/20 rounded-2xl p-4 flex flex-col min-h-[500px]">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.06] mb-4">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-300 font-mono">
                Listas para Entrega
              </h2>
            </div>
            <span className="text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full">
              {readyOrders.length}
            </span>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto">
            {readyOrders.length === 0 ? (
              <div className="flex items-center justify-center h-48 text-neutral-600 text-xs font-mono">
                Ninguna orden en mostrador
              </div>
            ) : (
              readyOrders.map((order) => (
                <OrderTicketCard
                  key={order.id}
                  order={order}
                  actionLabel="Entregar al Cliente"
                  actionColor="bg-emerald-500 hover:bg-emerald-400 text-black"
                  onAction={() => advanceStatus(order.id, 'SERVED')}
                />
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

function ItemModifiersBadges({ item }: { item: OrderItemDetail }) {
  const without = item.modifiers?.without || [];
  const extras = item.modifiers?.extras || [];
  const notes = item.notes;

  if (without.length === 0 && extras.length === 0 && !notes) return null;

  return (
    <div className="mt-1 space-y-1 pl-6">
      {(without.length > 0 || extras.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {without.map((w) => (
            <span
              key={w}
              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/35 uppercase tracking-tight"
            >
              ✕ {w}
            </span>
          ))}
          {extras.map((extra) => (
            <span
              key={extra.id}
              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
            >
              + {extra.name}
            </span>
          ))}
        </div>
      )}
      {notes && (
        <p className="text-[11px] font-mono text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-0.5">
          Nota: {notes}
        </p>
      )}
    </div>
  );
}

// Single Ticket Card in Kanban
const OrderTicketCard = React.memo(function OrderTicketCard({
  order,
  actionLabel,
  actionColor,
  onAction,
}: {
  order: OrderSummary;
  actionLabel: string;
  actionColor: string;
  onAction: () => void;
}) {
  const { parents, childrenByParent } = useMemo(() => {
    const childMap = new Map<string, OrderItemDetail[]>();
    const parentIds = new Set(order.items.filter((i) => !i.combo_parent_id).map((i) => i.id));
    const rootItems: OrderItemDetail[] = [];

    for (const item of order.items) {
      if (item.combo_parent_id && parentIds.has(item.combo_parent_id)) {
        const list = childMap.get(item.combo_parent_id) || [];
        list.push(item);
        childMap.set(item.combo_parent_id, list);
      } else {
        rootItems.push(item);
      }
    }

    return { parents: rootItems, childrenByParent: childMap };
  }, [order.items]);

  return (
    <div className="bg-[#16161c] border border-white/[0.08] rounded-xl p-4 space-y-3 shadow-lg hover:border-white/[0.15] transition-all">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <span className="text-2xl font-black font-mono text-white tracking-tight">
            #{order.order_number}
          </span>
          {order.customer_name && (
            <span className="text-xs text-amber-300 block font-medium mt-0.5">
              {order.customer_name}
            </span>
          )}
        </div>
        <TicketTimer createdAt={order.created_at} />
      </div>

      {/* Items List */}
      <div className="space-y-2 py-2 border-y border-white/[0.06] text-xs">
        {parents.map((item) => {
          const comboChildren = childrenByParent.get(item.id) || [];
          const isComboParent = comboChildren.length > 0;
          return (
            <div key={item.id} className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-white font-medium">
                  <strong className="text-amber-400 font-mono mr-1.5">{item.quantity}x</strong>
                  {item.product_name}
                </span>
                {isComboParent && (
                  <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 flex-shrink-0">
                    Combo
                  </span>
                )}
              </div>

              <ItemModifiersBadges item={item} />

              {isComboParent && (
                <div className="pl-5 space-y-1 border-l border-amber-500/30 ml-2 mt-1">
                  {comboChildren.map((child) => (
                    <div key={child.id}>
                      <span className="text-[11px] text-neutral-300 flex items-center gap-1">
                        <span className="text-amber-400/70">↳</span>
                        <strong className="font-mono text-neutral-400">{child.quantity}x</strong>
                        <span>{child.product_name}</span>
                      </span>
                      <ItemModifiersBadges item={child} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Action Button */}
      <button
        onClick={onAction}
        className={`w-full py-2.5 rounded-lg font-bold text-xs tracking-wide shadow-md transition-all active:scale-[0.98] ${actionColor}`}
      >
        {actionLabel} →
      </button>
    </div>
  );
});
