// ============================================================================
// lib/utils/liveStatus.ts — Copy Helpers & Shared SSE Status Hub
// ============================================================================

import {
  DEFAULT_SSE_RECONNECT_MS,
  DEFAULT_SSE_URL,
  createRealtimeSubscription,
  type EventSourceLike,
  type RealtimeSubscription,
  type RealtimeSubscriptionOptions,
} from './realtimeClient.ts';

export interface LiveStatusPresentation {
  text: 'En vivo' | 'Sin conexión';
  tone: 'live' | 'offline';
}

/**
 * Maps connection state to plain, non-technical Spanish copy for humans.
 */
export function getLiveStatusPresentation(connected: boolean | null): LiveStatusPresentation {
  if (connected === true) {
    return { text: 'En vivo', tone: 'live' };
  }
  return { text: 'Sin conexión', tone: 'offline' };
}

export interface SharedRealtimeStatusHub {
  subscribe: (listener: (connected: boolean) => void) => () => void;
  getSnapshot: () => boolean | null;
  getSubscriberCount: () => number;
  getOpenConnectionCount: () => number;
}

export interface SharedRealtimeStatusHubOptions {
  url?: string;
  reconnectDelayMs?: number;
  subscribeFn?: (options: RealtimeSubscriptionOptions) => RealtimeSubscription;
  createEventSource?: (url: string) => EventSourceLike;
}

/**
 * Ref-counted SSE status hub that shares a single `createRealtimeSubscription`
 * across all active subscribers in the same browser tab.
 * Opens zero connections when there are no subscribers and closes on last unmount.
 */
export function createSharedRealtimeStatusHub(
  options: SharedRealtimeStatusHubOptions = {}
): SharedRealtimeStatusHub {
  const {
    url = DEFAULT_SSE_URL,
    reconnectDelayMs = DEFAULT_SSE_RECONNECT_MS,
    subscribeFn = createRealtimeSubscription,
    createEventSource,
  } = options;

  const listeners = new Set<(connected: boolean) => void>();
  let subscription: RealtimeSubscription | null = null;
  let connected: boolean | null = null;
  let openConnectionCount = 0;

  const notify = (next: boolean) => {
    connected = next;
    for (const listener of listeners) {
      listener(next);
    }
  };

  const ensureConnected = () => {
    if (subscription) return;
    openConnectionCount += 1;
    subscription = subscribeFn({
      url,
      reconnectDelayMs,
      listeners: {},
      onOpen: () => notify(true),
      onError: () => notify(false),
      ...(createEventSource ? { createEventSource } : {}),
    });
  };

  const disconnectIfIdle = () => {
    if (listeners.size > 0 || !subscription) return;
    subscription.close();
    subscription = null;
    connected = null;
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      ensureConnected();
      if (connected !== null) {
        listener(connected);
      }
      return () => {
        listeners.delete(listener);
        disconnectIfIdle();
      };
    },
    getSnapshot: () => connected,
    getSubscriberCount: () => listeners.size,
    getOpenConnectionCount: () => openConnectionCount,
  };
}
