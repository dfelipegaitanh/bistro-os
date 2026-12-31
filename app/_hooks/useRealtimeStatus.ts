'use client';

import { useEffect, useState } from 'react';
import {
  createSharedRealtimeStatusHub,
  type SharedRealtimeStatusHub,
} from '@/lib/utils/liveStatus';

let defaultStatusHub: SharedRealtimeStatusHub | null = null;

function getDefaultStatusHub(): SharedRealtimeStatusHub {
  if (!defaultStatusHub) {
    defaultStatusHub = createSharedRealtimeStatusHub();
  }
  return defaultStatusHub;
}

export interface UseRealtimeStatusOptions {
  /** When false, no subscription or EventSource connection is created. */
  enabled?: boolean;
}

/**
 * Tracks whether the app's realtime channel is currently connected.
 * Reuses a single ref-counted `createRealtimeSubscription` per browser tab.
 */
export function useRealtimeStatus(options: UseRealtimeStatusOptions = {}): boolean | null {
  const { enabled = true } = options;
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    if (!enabled) {
      setConnected(null);
      return;
    }

    const hub = getDefaultStatusHub();
    setConnected(hub.getSnapshot());
    const unsubscribe = hub.subscribe((next) => {
      setConnected(next);
    });

    return () => {
      unsubscribe();
    };
  }, [enabled]);

  return enabled ? connected : null;
}

