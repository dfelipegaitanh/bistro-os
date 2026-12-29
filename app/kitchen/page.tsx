'use client';

import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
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
import {
  RecipeDrawerTarget,
  createRecipeDrawerTarget,
} from '@/lib/kitchen/recipeDrawer';
import {
  ORDER_STATUS_LABELS,
  UNDO_TOAST_DURATION_MS,
  applyOrderCreatedEvent,
  applyOrderStatusChangedEvent,
  canUndoTransition,
  isActiveOrderStatus,
} from '@/lib/kitchen/orderLifecycle';
import {
  KITCHEN_STATIONS,
  KitchenStation,
  countOrdersByStation,
  filterOrdersByStation,
} from '@/lib/kitchen/stations';
import { OrderTicketCard } from './_components/OrderTicketCard';
import { RecipeQuickDrawer } from './_components/RecipeQuickDrawer';
import { OrderHistoryDrawer } from './_components/OrderHistoryDrawer';

interface UndoToastState {
  orderId: string;
  orderNumber: number;
  oldStatus: OrderStatus;
  newStatus: OrderStatus;
}

export default function KitchenPage() {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [connected, setConnected] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [wakeLockSupported, setWakeLockSupported] = useState<boolean>(false);
  const [recipeDrawerTarget, setRecipeDrawerTarget] = useState<RecipeDrawerTarget | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [undoBusy, setUndoBusy] = useState<boolean>(false);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [historyOrders, setHistoryOrders] = useState<OrderSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [reopeningOrderId, setReopeningOrderId] = useState<string | null>(null);
  const [activeStation, setActiveStation] = useState<KitchenStation>('all');

  const ordersRef = useRef<OrderSummary[]>(orders);
  ordersRef.current = orders;

  const soundEnabledRef = useRef<boolean>(true);
  soundEnabledRef.current = soundEnabled;

  const historyOpenRef = useRef<boolean>(false);
  historyOpenRef.current = historyOpen;

  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch('/api/orders?scope=history&limit=30', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.success && Array.isArray(data.orders)) {
        setHistoryOrders(data.orders);
      } else {
        setHistoryError(data?.error || 'No se pudo cargar el historial');
      }
    } catch (err) {
      console.error('Error fetching order history:', err);
      setHistoryError('Error de conexión al cargar el historial');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const showUndoToast = useCallback((toast: UndoToastState) => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(toast);
    undoTimerRef.current = setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, UNDO_TOAST_DURATION_MS);
  }, []);

  const dismissUndoToast = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    };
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
              setOrders((prev) => applyOrderCreatedEvent(prev, newOrder));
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
            const statusPayload = {
              order_id: payload.order_id as string,
              new_status: payload.new_status as OrderStatus,
              updated_at: payload.updated_at as string | undefined,
              order: payload.order as OrderSummary | undefined,
            };
            const missingActiveOrder =
              isActiveOrderStatus(statusPayload.new_status) &&
              !statusPayload.order &&
              !ordersRef.current.some((o) => o.id === statusPayload.order_id);

            setOrders((prev) => applyOrderStatusChangedEvent(prev, statusPayload).orders);
            if (missingActiveOrder) {
              fetchOrders();
            }
            if (historyOpenRef.current) {
              fetchHistory();
            }
          } catch (err) {
            console.error('Error parsing ORDER_STATUS_CHANGED:', err);
          }
        },
      },
    });

    return () => {
      subscription.close();
    };
  }, [fetchOrders, fetchHistory]);

  const handleInspectRecipe = useCallback((order: OrderSummary, item: OrderItemDetail) => {
    setRecipeDrawerTarget(createRecipeDrawerTarget(order, item));
  }, []);

  const handleCloseRecipeDrawer = useCallback(() => {
    setRecipeDrawerTarget(null);
  }, []);

  const handleOpenHistory = useCallback(() => {
    setHistoryOpen(true);
    fetchHistory();
  }, [fetchHistory]);

  const handleCloseHistory = useCallback(() => {
    setHistoryOpen(false);
  }, []);

  // Status transitions
  const transitionOrderStatus = useCallback(
    async (
      order: Pick<OrderSummary, 'id' | 'order_number' | 'status'>,
      nextStatus: OrderStatus,
      options: { offerUndo?: boolean } = {}
    ) => {
      const { offerUndo = true } = options;
      const oldStatus = order.status;
      try {
        const res = await fetch(`/api/orders/${order.id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          const updatedOrder: OrderSummary | undefined = data.order;
          const statusPayload = {
            order_id: order.id,
            new_status: nextStatus,
            updated_at: updatedOrder?.updated_at,
            order: updatedOrder,
          };
          const missingActiveOrder =
            isActiveOrderStatus(nextStatus) &&
            !updatedOrder &&
            !ordersRef.current.some((o) => o.id === order.id);

          setOrders((prev) => applyOrderStatusChangedEvent(prev, statusPayload).orders);
          if (missingActiveOrder) {
            fetchOrders();
          }
          if (offerUndo && canUndoTransition(oldStatus, nextStatus)) {
            showUndoToast({
              orderId: order.id,
              orderNumber: order.order_number,
              oldStatus,
              newStatus: nextStatus,
            });
          }
          if (historyOpenRef.current) {
            fetchHistory();
          }
          return true;
        }
      } catch (err) {
        console.error('Error updating status:', err);
      }
      return false;
    },
    [fetchOrders, fetchHistory, showUndoToast]
  );

  const handleUndoLastTransition = useCallback(async () => {
    if (!undoToast || undoBusy) return;
    setUndoBusy(true);
    try {
      await transitionOrderStatus(
        {
          id: undoToast.orderId,
          order_number: undoToast.orderNumber,
          status: undoToast.newStatus,
        },
        undoToast.oldStatus,
        { offerUndo: false }
      );
      dismissUndoToast();
    } finally {
      setUndoBusy(false);
    }
  }, [undoToast, undoBusy, transitionOrderStatus, dismissUndoToast]);

  const handleReopenFromHistory = useCallback(
    async (order: OrderSummary) => {
      setReopeningOrderId(order.id);
      try {
        await transitionOrderStatus(order, 'READY', { offerUndo: true });
      } finally {
        setReopeningOrderId(null);
      }
    },
    [transitionOrderStatus]
  );

  const stationCounts = useMemo(() => countOrdersByStation(orders), [orders]);
  const visibleOrders = useMemo(
    () => filterOrdersByStation(orders, activeStation),
    [orders, activeStation]
  );

  const pendingOrders = visibleOrders.filter((o) => o.status === 'PENDING');
  const inPrepOrders = visibleOrders.filter((o) => o.status === 'IN_PREP');
  const readyOrders = visibleOrders.filter((o) => o.status === 'READY');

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

          <button
            type="button"
            onClick={handleOpenHistory}
            className="text-xs font-mono text-neutral-300 hover:text-amber-300 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] transition-all flex items-center gap-1.5"
          >
            <span>📜</span>
            <span>Historial</span>
          </button>

          <Link
            href="/board"
            className="text-xs font-mono text-neutral-300 hover:text-sky-300 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] transition-all"
          >
            📺 Turnos
          </Link>

          <Link
            href="/kiosk"
            className="text-xs font-mono text-neutral-400 hover:text-white px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] transition-all"
          >
            Abrir Kiosko →
          </Link>
        </div>
      </header>

      {/* Kitchen Station Filter Bar */}
      <div className="border-b border-white/[0.06] bg-[#0c0c10]/90 px-6 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-500 mr-1 flex-shrink-0">
            Estación:
          </span>
          {KITCHEN_STATIONS.map((station) => {
            const isSelected = activeStation === station.id;
            const count = stationCounts[station.id];
            return (
              <button
                key={station.id}
                type="button"
                onClick={() => setActiveStation(station.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 border ${
                  isSelected
                    ? 'bg-amber-500 text-black border-amber-400 shadow-md shadow-amber-500/20'
                    : 'bg-[#14141a] text-neutral-300 hover:text-white hover:bg-[#1a1a22] border-white/[0.08]'
                }`}
              >
                <span>{station.icon}</span>
                <span>{station.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                    isSelected ? 'bg-black/20 text-black' : 'bg-white/[0.06] text-neutral-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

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
                  activeStation={activeStation}
                  actionLabel="Comenzar Preparación"
                  actionColor="bg-amber-500 hover:bg-amber-400 text-black"
                  onAction={() => transitionOrderStatus(order, 'IN_PREP')}
                  onCancel={() => transitionOrderStatus(order, 'CANCELLED', { offerUndo: false })}
                  onInspectRecipe={handleInspectRecipe}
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
                  activeStation={activeStation}
                  actionLabel="Marcar Listo"
                  actionColor="bg-blue-500 hover:bg-blue-400 text-white"
                  onAction={() => transitionOrderStatus(order, 'READY')}
                  onCancel={() => transitionOrderStatus(order, 'CANCELLED', { offerUndo: false })}
                  onInspectRecipe={handleInspectRecipe}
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
                  activeStation={activeStation}
                  actionLabel="Entregar al Cliente"
                  actionColor="bg-emerald-500 hover:bg-emerald-400 text-black"
                  onAction={() => transitionOrderStatus(order, 'SERVED')}
                  onCancel={() => transitionOrderStatus(order, 'CANCELLED', { offerUndo: false })}
                  onInspectRecipe={handleInspectRecipe}
                />
              ))
            )}
          </div>
        </section>
      </main>

      {/* Floating 6-second Undo Toast */}
      {undoToast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#181820] border border-amber-500/45 shadow-2xl shadow-black/80 rounded-2xl px-4 py-3 flex items-center gap-3 text-xs font-mono text-white"
        >
          <span>
            Ticket <strong className="text-amber-300">#{undoToast.orderNumber}</strong> →{' '}
            <strong className="text-emerald-300">
              {ORDER_STATUS_LABELS[undoToast.newStatus]}
            </strong>
          </span>
          <button
            type="button"
            disabled={undoBusy}
            onClick={handleUndoLastTransition}
            className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold transition-colors disabled:opacity-50"
          >
            {undoBusy ? 'Revirtiendo...' : 'Deshacer'}
          </button>
          <button
            type="button"
            onClick={dismissUndoToast}
            aria-label="Cerrar aviso"
            className="text-neutral-400 hover:text-white px-1"
          >
            ✕
          </button>
        </div>
      )}

      <RecipeQuickDrawer
        target={recipeDrawerTarget}
        onClose={handleCloseRecipeDrawer}
      />

      <OrderHistoryDrawer
        isOpen={historyOpen}
        orders={historyOrders}
        loading={historyLoading}
        error={historyError}
        reopeningOrderId={reopeningOrderId}
        onClose={handleCloseHistory}
        onRefresh={fetchHistory}
        onReopen={handleReopenFromHistory}
      />
    </div>
  );
}
