import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  activateKdsMedia,
  deriveAudioStatus,
  deriveWakeLockStatus,
  getAudioBadgeLabel,
  getWakeLockBadgeLabel,
  shouldPlayChimeOnNewOrder,
  toggleWakeLockState,
} from '../lib/kitchen/kdsControls.ts';
import { isAudioUnlocked, playOrderChime, unlockAudioContext } from '../lib/utils/audio.ts';
import { wakeLockManager } from '../lib/utils/wakeLock.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test('deriveAudioStatus, deriveWakeLockStatus, and labels cover every KDS control state', () => {
  assert.equal(deriveAudioStatus(false, false), 'muted');
  assert.equal(deriveAudioStatus(false, true), 'muted');
  assert.equal(deriveAudioStatus(true, false), 'blocked');
  assert.equal(deriveAudioStatus(true, true), 'ready');

  assert.equal(getAudioBadgeLabel('ready'), 'Chime Activo');
  assert.equal(getAudioBadgeLabel('blocked'), 'Audio bloqueado');
  assert.equal(getAudioBadgeLabel('muted'), 'Chime Mudo');

  assert.equal(shouldPlayChimeOnNewOrder(true, true), true);
  assert.equal(shouldPlayChimeOnNewOrder(true, false), false);
  assert.equal(shouldPlayChimeOnNewOrder(false, true), false);

  assert.equal(deriveWakeLockStatus(false, false), 'unsupported');
  assert.equal(deriveWakeLockStatus(false, true), 'unsupported');
  assert.equal(deriveWakeLockStatus(true, true), 'on');
  assert.equal(deriveWakeLockStatus(true, false), 'off');

  assert.equal(getWakeLockBadgeLabel('on'), 'Pantalla fija: ON');
  assert.equal(getWakeLockBadgeLabel('off'), 'Pantalla fija: OFF');
  assert.equal(getWakeLockBadgeLabel('unsupported'), 'Pantalla fija: N/D');
});

test('activateKdsMedia unlocks audio and acquires wake lock safely across success, opt-out, and rejection paths', async () => {
  let wakeRequests = 0;

  // Both succeed on first user gesture
  const ok = await activateKdsMedia({
    unlockAudio: async () => true,
    wakeLockDesired: true,
    isWakeLockActive: () => false,
    requestWakeLock: async () => {
      wakeRequests += 1;
      return true;
    },
  });
  assert.deepEqual(ok, { audioUnlocked: true, wakeLockActive: true });
  assert.equal(wakeRequests, 1);

  // Skips redundant request when wake lock is already active
  const alreadyActive = await activateKdsMedia({
    unlockAudio: async () => true,
    wakeLockDesired: true,
    isWakeLockActive: () => true,
    requestWakeLock: async () => {
      wakeRequests += 1;
      return true;
    },
  });
  assert.deepEqual(alreadyActive, { audioUnlocked: true, wakeLockActive: true });
  assert.equal(wakeRequests, 1);

  // Respects wakeLockDesired = false (user manually turned Pantalla fija OFF)
  const optedOut = await activateKdsMedia({
    unlockAudio: async () => true,
    wakeLockDesired: false,
    isWakeLockActive: () => false,
    requestWakeLock: async () => {
      wakeRequests += 1;
      return true;
    },
  });
  assert.deepEqual(optedOut, { audioUnlocked: true, wakeLockActive: false });
  assert.equal(wakeRequests, 1);

  // Handles rejected browser permissions gracefully without throwing
  const rejected = await activateKdsMedia({
    unlockAudio: async () => {
      throw new Error('NotAllowedError');
    },
    wakeLockDesired: true,
    isWakeLockActive: () => false,
    requestWakeLock: async () => {
      throw new Error('NotAllowedError');
    },
  });
  assert.deepEqual(rejected, { audioUnlocked: false, wakeLockActive: false });
});

test('toggleWakeLockState handles ON->OFF release, OFF->ON request, denial, and unsupported fallback', async () => {
  let released = 0;
  let requested = 0;

  // Unsupported browser -> no-op
  const unsupported = await toggleWakeLockState(false, false, {
    request: async () => {
      requested += 1;
      return true;
    },
    release: async () => {
      released += 1;
    },
  });
  assert.deepEqual(unsupported, { desired: false, active: false });
  assert.equal(requested, 0);
  assert.equal(released, 0);

  // Currently ON -> releases and marks desired = false
  const turnedOff = await toggleWakeLockState(true, true, {
    request: async () => true,
    release: async () => {
      released += 1;
    },
  });
  assert.deepEqual(turnedOff, { desired: false, active: false });
  assert.equal(released, 1);

  // Currently OFF -> requests and succeeds
  const turnedOn = await toggleWakeLockState(false, true, {
    request: async () => {
      requested += 1;
      return true;
    },
    release: async () => {},
  });
  assert.deepEqual(turnedOn, { desired: true, active: true });
  assert.equal(requested, 1);

  // Currently OFF -> browser rejects request
  const denied = await toggleWakeLockState(false, true, {
    request: async () => {
      throw new Error('Blocked');
    },
    release: async () => {},
  });
  assert.deepEqual(denied, { desired: true, active: false });
});

test('lib/utils/audio.ts and lib/utils/wakeLock.ts degrade gracefully when browser APIs are absent', async () => {
  assert.equal(isAudioUnlocked(), false);
  assert.equal(await unlockAudioContext(), false);
  assert.doesNotThrow(() => playOrderChime());

  const notifications: Array<{ active: boolean; supported: boolean }> = [];
  const unsubscribe = wakeLockManager.subscribe((active, supported) => {
    notifications.push({ active, supported });
  });

  assert.equal(wakeLockManager.isSupported(), false);
  assert.equal(wakeLockManager.isActive(), false);
  assert.deepEqual(notifications, [{ active: false, supported: false }]);

  const acquired = await wakeLockManager.request();
  assert.equal(acquired, false);
  await wakeLockManager.release();
  unsubscribe();
});

test('app/kitchen/** contains zero local AudioContext instantiations and uses shared audio, wakeLock, and realtimeClient utilities', () => {
  const kitchenDir = path.join(ROOT_DIR, 'app', 'kitchen');
  const kitchenFiles = collectTsFiles(kitchenDir);
  assert.ok(kitchenFiles.length > 0, 'Expected files under app/kitchen');

  for (const file of kitchenFiles) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(
      src,
      /new\s+(window\.)?(webkit)?AudioContext\s*\(/,
      `Found prohibited local AudioContext instantiation in ${path.relative(ROOT_DIR, file)}`
    );
    assert.doesNotMatch(
      src,
      /function\s+playKitchenChime\b/,
      `Found legacy playKitchenChime in ${path.relative(ROOT_DIR, file)}`
    );
  }

  const kitchenPageSrc = fs.readFileSync(path.join(kitchenDir, 'page.tsx'), 'utf8');
  assert.match(kitchenPageSrc, /from\s+['"]@\/lib\/utils\/audio['"]/);
  assert.match(kitchenPageSrc, /from\s+['"]@\/lib\/utils\/wakeLock['"]/);
  assert.match(kitchenPageSrc, /from\s+['"]@\/lib\/utils\/realtimeClient['"]/);
  assert.match(kitchenPageSrc, /createRealtimeSubscription\s*\(/);
  assert.match(kitchenPageSrc, /isReconnect/);
});
