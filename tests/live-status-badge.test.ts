import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSharedRealtimeStatusHub,
  getLiveStatusPresentation,
} from '../lib/utils/liveStatus.ts';
import type { EventSourceLike } from '../lib/utils/realtimeClient.ts';

class FakeEventSource implements EventSourceLike {
  url: string;
  onopen: ((ev: any) => any) | null = null;
  onerror: ((ev: any) => any) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(_type: string, _listener: (event: MessageEvent) => void) {}

  close() {
    this.closed = true;
  }

  triggerOpen() {
    this.onopen?.({});
  }

  triggerError() {
    this.onerror?.({});
  }
}

test('getLiveStatusPresentation returns plain Spanish copy without technical SSE jargon', () => {
  assert.deepEqual(getLiveStatusPresentation(true), { text: 'En vivo', tone: 'live' });
  assert.deepEqual(getLiveStatusPresentation(false), { text: 'Sin conexión', tone: 'offline' });
  assert.deepEqual(getLiveStatusPresentation(null), { text: 'Sin conexión', tone: 'offline' });
});

test('createSharedRealtimeStatusHub shares one SSE connection across subscribers and closes on last unmount', () => {
  const created: FakeEventSource[] = [];
  const hub = createSharedRealtimeStatusHub({
    createEventSource: (url) => {
      const es = new FakeEventSource(url);
      created.push(es);
      return es;
    },
  });

  assert.equal(created.length, 0);
  assert.equal(hub.getSubscriberCount(), 0);

  const eventsA: boolean[] = [];
  const eventsB: boolean[] = [];
  const unsubA = hub.subscribe((state) => eventsA.push(state));
  const unsubB = hub.subscribe((state) => eventsB.push(state));

  assert.equal(created.length, 1);
  assert.equal(hub.getOpenConnectionCount(), 1);
  assert.equal(hub.getSubscriberCount(), 2);

  created[0].triggerOpen();
  assert.deepEqual(eventsA, [true]);
  assert.deepEqual(eventsB, [true]);

  created[0].triggerError();
  assert.deepEqual(eventsA, [true, false]);
  assert.deepEqual(eventsB, [true, false]);

  unsubA();
  assert.equal(hub.getSubscriberCount(), 1);

  unsubB();
  assert.equal(hub.getSubscriberCount(), 0);
  assert.equal(hub.getSnapshot(), null);
});

test('LiveStatusBadge and useRealtimeStatus reuse createRealtimeSubscription without raw EventSource', () => {
  const hookSrc = fs.readFileSync(
    path.join(process.cwd(), 'app/_hooks/useRealtimeStatus.ts'),
    'utf-8'
  );
  const badgeSrc = fs.readFileSync(
    path.join(process.cwd(), 'app/_components/LiveStatusBadge.tsx'),
    'utf-8'
  );

  assert.doesNotMatch(hookSrc, /new\s+EventSource\s*\(/);
  assert.doesNotMatch(badgeSrc, /new\s+EventSource\s*\(/);
  assert.match(hookSrc, /createSharedRealtimeStatusHub/);
  assert.match(badgeSrc, /getLiveStatusPresentation/);
});

test('LiveStatusBadge is mounted globally in app/layout.tsx and home page opens zero duplicate SSE connections', () => {
  const layoutSrc = fs.readFileSync(path.join(process.cwd(), 'app/layout.tsx'), 'utf-8');
  const homeSrc = fs.readFileSync(path.join(process.cwd(), 'app/page.tsx'), 'utf-8');

  assert.match(layoutSrc, /<LiveStatusBadge\s+enabled/);
  assert.doesNotMatch(homeSrc, /new\s+EventSource\s*\(/);
});
