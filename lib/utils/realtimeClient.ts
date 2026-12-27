export interface EventSourceLike {
  onopen: ((ev: any) => any) | null;
  onerror: ((ev: any) => any) | null;
  addEventListener: (type: string, listener: (event: MessageEvent) => void) => void;
  close: () => void;
}

export interface RealtimeOpenContext {
  isReconnect: boolean;
}

export interface RealtimeSubscriptionOptions {
  url?: string;
  reconnectDelayMs?: number;
  listeners: Record<string, (event: MessageEvent) => void>;
  onOpen?: (context: RealtimeOpenContext) => void;
  onError?: () => void;
  createEventSource?: (url: string) => EventSourceLike;
  scheduleTimer?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  clearScheduledTimer?: (timer: ReturnType<typeof setTimeout>) => void;
}

export interface RealtimeSubscription {
  close: () => void;
}

export const DEFAULT_SSE_URL = '/api/realtime';
export const DEFAULT_SSE_RECONNECT_MS = 3000;

/**
 * Manages a resilient Server-Sent Events connection with automatic reconnect backoff.
 * Reports `isReconnect: true` on open whenever recovering from a previous connection or error.
 */
export function createRealtimeSubscription(
  options: RealtimeSubscriptionOptions
): RealtimeSubscription {
  const {
    url = DEFAULT_SSE_URL,
    reconnectDelayMs = DEFAULT_SSE_RECONNECT_MS,
    listeners,
    onOpen,
    onError,
    createEventSource = (targetUrl) => new EventSource(targetUrl),
    scheduleTimer = (fn, delay) => setTimeout(fn, delay),
    clearScheduledTimer = (timer) => clearTimeout(timer),
  } = options;

  let es: EventSourceLike | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  let hasOpenedOnce = false;
  let hadError = false;

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    reconnectTimer = scheduleTimer(() => {
      reconnectTimer = null;
      connect();
    }, reconnectDelayMs);
  };

  const connect = () => {
    if (closed) return;

    if (reconnectTimer !== null) {
      clearScheduledTimer(reconnectTimer);
      reconnectTimer = null;
    }

    if (es) {
      try {
        es.close();
      } catch {
        // ignore close errors on stale socket
      }
      es = null;
    }

    let instance: EventSourceLike;
    try {
      instance = createEventSource(url);
    } catch {
      hadError = true;
      onError?.();
      scheduleReconnect();
      return;
    }

    es = instance;

    instance.onopen = () => {
      if (closed || es !== instance) return;
      const isReconnect = hasOpenedOnce || hadError;
      hasOpenedOnce = true;
      hadError = false;
      onOpen?.({ isReconnect });
    };

    instance.onerror = () => {
      if (closed || es !== instance) return;
      hadError = true;
      onError?.();
      try {
        instance.close();
      } catch {
        // ignore close errors
      }
      es = null;
      scheduleReconnect();
    };

    for (const [eventName, handler] of Object.entries(listeners)) {
      instance.addEventListener(eventName, (event) => {
        if (closed || es !== instance) return;
        handler(event);
      });
    }
  };

  connect();

  return {
    close: () => {
      closed = true;
      if (reconnectTimer !== null) {
        clearScheduledTimer(reconnectTimer);
        reconnectTimer = null;
      }
      if (es) {
        try {
          es.close();
        } catch {
          // ignore close errors
        }
        es = null;
      }
    },
  };
}
