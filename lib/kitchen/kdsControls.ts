export type KdsAudioStatus = 'muted' | 'blocked' | 'ready';
export type KdsWakeLockStatus = 'unsupported' | 'on' | 'off';

export function deriveAudioStatus(soundEnabled: boolean, audioUnlocked: boolean): KdsAudioStatus {
  if (!soundEnabled) return 'muted';
  return audioUnlocked ? 'ready' : 'blocked';
}

export function deriveWakeLockStatus(supported: boolean, active: boolean): KdsWakeLockStatus {
  if (!supported) return 'unsupported';
  return active ? 'on' : 'off';
}

export function getAudioBadgeLabel(status: KdsAudioStatus): string {
  switch (status) {
    case 'ready':
      return 'Chime Activo';
    case 'blocked':
      return 'Audio bloqueado';
    case 'muted':
      return 'Chime Mudo';
  }
}

export function getWakeLockBadgeLabel(status: KdsWakeLockStatus): string {
  switch (status) {
    case 'on':
      return 'Pantalla fija: ON';
    case 'off':
      return 'Pantalla fija: OFF';
    case 'unsupported':
      return 'Pantalla fija: N/D';
  }
}

export function shouldPlayChimeOnNewOrder(soundEnabled: boolean, audioUnlocked: boolean): boolean {
  return soundEnabled && audioUnlocked;
}

export interface KdsMediaActivationDeps {
  unlockAudio: () => Promise<boolean>;
  wakeLockDesired: boolean;
  isWakeLockActive: () => boolean;
  requestWakeLock: () => Promise<boolean>;
}

/**
 * Coordinates unlocking Web Audio and re-acquiring Screen Wake Lock on user interaction.
 * Never throws even if browser permissions reject either API.
 */
export async function activateKdsMedia(
  deps: KdsMediaActivationDeps
): Promise<{ audioUnlocked: boolean; wakeLockActive: boolean }> {
  let audioUnlocked = false;
  try {
    audioUnlocked = await deps.unlockAudio();
  } catch {
    audioUnlocked = false;
  }

  let wakeLockActive = false;
  try {
    if (deps.isWakeLockActive()) {
      wakeLockActive = true;
    } else if (deps.wakeLockDesired) {
      wakeLockActive = await deps.requestWakeLock();
    }
  } catch {
    wakeLockActive = false;
  }

  return { audioUnlocked, wakeLockActive };
}

export interface WakeLockToggleDeps {
  request: () => Promise<boolean>;
  release: () => Promise<void>;
}

/**
 * Toggles Screen Wake Lock cleanly with graceful fallback when unsupported or denied.
 */
export async function toggleWakeLockState(
  currentlyActive: boolean,
  supported: boolean,
  deps: WakeLockToggleDeps
): Promise<{ desired: boolean; active: boolean }> {
  if (!supported) {
    return { desired: false, active: false };
  }

  if (currentlyActive) {
    try {
      await deps.release();
    } catch {
      // ignore release failure
    }
    return { desired: false, active: false };
  }

  try {
    const acquired = await deps.request();
    return { desired: true, active: acquired };
  } catch {
    return { desired: true, active: false };
  }
}
