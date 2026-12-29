import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SSE_RECONNECT_MS,
  DEFAULT_SSE_URL,
  createRealtimeSubscription,
} from '../lib/utils/realtimeClient.ts';
import type { EventSourceLike } from '../lib/utils/realtimeClient.ts';

class FakeEventSource implements EventSourceLike {
  url: string;
  onopen: ((ev?: any) => any) | null = null;
  onerror: ((ev?: any) => any) | null = null;
  closed = false;
  listeners = new Map<string, Array<(event: MessageEvent) => void>>();

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  emit(type: string, data: unknown) {
    const list = this.listeners.get(type) ?? [];
    const event = { data: JSON.stringify(data) } as MessageEvent;
    for (const fn of list) fn(event);
  }

  close() {
    this.closed = true;
  }
}

function createFakeScheduler() {
  let nextId = 1;
  const tasks = new Map<number, { fn: () => void; delayMs: number }>();

  return {
    tasks,
    scheduleTimer: (fn: () => void, delayMs: number) => {
      const id = nextId++;
      tasks.set(id, { fn, delayMs });
      return id as unknown as ReturnType<typeof setTimeout>;
    },
    clearScheduledTimer: (timer: ReturnType<typeof setTimeout>) => {
      tasks.delete(timer as unknown as number);
    },
    flushNext: () => {
      const first = tasks.entries().next();
      if (first.done) return false;
      const [id, task] = first.value;
      tasks.delete(id);
      task.fn();
      return true;
    },
  };
}

test('createRealtimeSubscription connects, dispatches SSE listeners, and marks first open as non-reconnect', () => {
  const created: FakeEventSource[] = [];
  const openEvents: boolean[] = [];
  const catalogUpdates: string[] = [];

  const sub = createRealtimeSubscription({
    listeners: {
      CATALOG_UPDATED: (ev) => catalogUpdates.push(String(ev.data)),
    },
    onOpen: ({ isReconnect }) => openEvents.push(isReconnect),
    createEventSource: (url) => {
      const es = new FakeEventSource(url);
      created.push(es);
      return es;
    },
  });

  assert.equal(created.length, 1);
  assert.equal(created[0].url, DEFAULT_SSE_URL);

  created[0].onopen?.();
  assert.deepEqual(openEvents, [false]);

  created[0].emit('CATALOG_UPDATED', { timestamp: 123 });
  assert.equal(catalogUpdates.length, 1);
  assert.equal(catalogUpdates[0], '{"timestamp":123}');

  sub.close();
  assert.equal(created[0].closed, true);
});

test('createRealtimeSubscription closes socket on error, deduplicates reconnect timer at 3000ms, and flags isReconnect=true on recovery', () => {
  const created: FakeEventSource[] = [];
  const openEvents: boolean[] = [];
  let errorCount = 0;
  const scheduler = createFakeScheduler();

  const sub = createRealtimeSubscription({
    reconnectDelayMs: DEFAULT_SSE_RECONNECT_MS,
    listeners: {},
    onOpen: ({ isReconnect }) => openEvents.push(isReconnect),
    onError: () => {
      errorCount += 1;
    },
    createEventSource: (url) => {
      const es = new FakeEventSource(url);
      created.push(es);
      return es;
    },
    scheduleTimer: scheduler.scheduleTimer,
    clearScheduledTimer: scheduler.clearScheduledTimer,
  });

  // Initial open succeeds
  created[0].onopen?.();
  assert.deepEqual(openEvents, [false]);

  // Network drops -> error fires twice on stale instance
  created[0].onerror?.();
  created[0].onerror?.();

  assert.equal(created[0].closed, true);
  assert.equal(errorCount, 1); // 2nd error ignored because es !== instance
  assert.equal(scheduler.tasks.size, 1);
  const scheduled = Array.from(scheduler.tasks.values())[0];
  assert.equal(scheduled.delayMs, 3000);

  // Backoff elapses -> reconnects and marks isReconnect = true
  assert.equal(scheduler.flushNext(), true);
  assert.equal(created.length, 2);
  created[1].onopen?.();
  assert.deepEqual(openEvents, [false, true]);

  sub.close();
});

test('createRealtimeSubscription recovers when initial EventSource constructor throws and reports isReconnect=true once connected', () => {
  const created: FakeEventSource[] = [];
  const openEvents: boolean[] = [];
  let attempts = 0;
  let errorCount = 0;
  const scheduler = createFakeScheduler();

  const sub = createRealtimeSubscription({
    listeners: {},
    onOpen: ({ isReconnect }) => openEvents.push(isReconnect),
    onError: () => {
      errorCount += 1;
    },
    createEventSource: (url) => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('SSE unavailable');
      }
      const es = new FakeEventSource(url);
      created.push(es);
      return es;
    },
    scheduleTimer: scheduler.scheduleTimer,
    clearScheduledTimer: scheduler.clearScheduledTimer,
  });

  assert.equal(errorCount, 1);
  assert.equal(scheduler.tasks.size, 1);

  scheduler.flushNext();
  assert.equal(created.length, 1);
  created[0].onopen?.();
  // Because an error happened before the first successful open, caller should resync
  assert.deepEqual(openEvents, [true]);

  sub.close();
});

test('createRealtimeSubscription close() cancels pending reconnect timers and suppresses late events', () => {
  const created: FakeEventSource[] = [];
  let catalogCount = 0;
  let openCount = 0;
  const scheduler = createFakeScheduler();

  const sub = createRealtimeSubscription({
    listeners: {
      CATALOG_UPDATED: () => {
        catalogCount += 1;
      },
    },
    onOpen: () => {
      openCount += 1;
    },
    createEventSource: (url) => {
      const es = new FakeEventSource(url);
      created.push(es);
      return es;
    },
    scheduleTimer: scheduler.scheduleTimer,
    clearScheduledTimer: scheduler.clearScheduledTimer,
  });

  // Trigger error so reconnect timer is pending
  created[0].onerror?.();
  assert.equal(scheduler.tasks.size, 1);

  // Close before timer fires
  sub.close();
  assert.equal(scheduler.tasks.size, 0);

  // Late events on stale socket must be ignored
  created[0].onopen?.();
  created[0].emit('CATALOG_UPDATED', { timestamp: 999 });
  assert.equal(openCount, 0);
  assert.equal(catalogCount, 0);
});

test('app/kiosk/page.tsx does not poll loadMenu on a 3s interval and uses createRealtimeSubscription', () => {
  const kioskPagePath = path.resolve(import.meta.dirname, '..', 'app', 'kiosk', 'page.tsx');
  const source = fs.readFileSync(kioskPagePath, 'utf8');

  assert.doesNotMatch(source, /setInterval\s*\([^)]*loadMenu/);
  assert.match(source, /createRealtimeSubscription\s*\(/);
  assert.match(source, /CATALOG_UPDATED/);
  assert.match(source, /visibilitychange/);
});
