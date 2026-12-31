'use client';

import React from 'react';
import { getLiveStatusPresentation } from '@/lib/utils/liveStatus';
import { useRealtimeStatus } from '@/app/_hooks/useRealtimeStatus';

export interface LiveStatusBadgeProps {
  /**
   * Optional controlled state for pages that already own a `createRealtimeSubscription`.
   * When omitted, the badge subscribes through the shared ref-counted status hub.
   */
  connected?: boolean | null;
  /** Only connects to the shared hub when true (ignored in controlled mode). */
  enabled?: boolean;
  className?: string;
}

/**
 * Reusable live-connection status pill with plain Spanish labels ("En vivo" / "Sin conexión").
 */
export function LiveStatusBadge({
  connected: controlledConnected,
  enabled = true,
  className = '',
}: LiveStatusBadgeProps) {
  const isControlled = controlledConnected !== undefined;
  const hookConnected = useRealtimeStatus({ enabled: !isControlled && enabled });
  const connected = isControlled ? controlledConnected : hookConnected;
  const { text, tone } = getLiveStatusPresentation(connected);
  const isLive = tone === 'live';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0c0c10]/95 backdrop-blur-md border border-white/[0.12] text-neutral-200 ${className}`.trim()}
    >
      <span
        className={`w-2 h-2 rounded-full ${
          isLive
            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)] animate-pulse'
            : 'bg-neutral-500'
        }`}
      />
      <span className="text-[11px] font-mono">{text}</span>
    </div>
  );
}

