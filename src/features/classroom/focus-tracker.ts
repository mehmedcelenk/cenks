import { broadcastInstantPresence } from './room-presence-realtime.ts';
import { roomService } from './room-service.ts';

/** Odak/çıkış takibi (AWAY) aktif. Yalnızca gerçek sekme/uygulama çıkışı (document.hidden) sayılır. */
export const FOCUS_TRACKING_ENABLED = true;

const AWAY_GRACE_MS = 2000;

let initialized = false;
let awayTimer: ReturnType<typeof setTimeout> | null = null;
let wakeLock: { release?: () => Promise<void> } | null = null;

function clearAwayTimer(): void {
  if (awayTimer) {
    clearTimeout(awayTimer);
    awayTimer = null;
  }
}

async function syncWakeLock(active: boolean): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
  if (!wl) return;
  if (!active) {
    await wakeLock?.release?.().catch(() => {});
    wakeLock = null;
    return;
  }
  if (wakeLock || document.hidden) return;
  try {
    wakeLock = await wl.request('screen');
  } catch {
    wakeLock = null;
  }
}

function scheduleAway(): void {
  if (!FOCUS_TRACKING_ENABLED || !roomService.getState().roomId || awayTimer) return;
  awayTimer = setTimeout(() => {
    awayTimer = null;
    if (document.hidden) {
      broadcastInstantPresence(false);
      roomService.setVisibility(false);
    }
  }, AWAY_GRACE_MS);
}

function markReturned(): void {
  clearAwayTimer();
  if (!document.hidden && roomService.getState().roomId) {
    if (FOCUS_TRACKING_ENABLED) {
      broadcastInstantPresence(true);
      roomService.setVisibility(true);
    }
    void syncWakeLock(true);
  }
}

/**
 * Gerçek görünürlük (document.hidden) ve WakeLock takibi.
 * Mobil kaydırma / adres çubuğu daralması veya bildirim odağı yanlışlıkla çıkış sayılmaz.
 */
export function initFocusTracker(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  roomService.subscribe(room => {
    const inRoom = Boolean(room.roomId);
    if (!inRoom) clearAwayTimer();
    void syncWakeLock(inRoom);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) scheduleAway();
    else markReturned();
  });

  if (!FOCUS_TRACKING_ENABLED) return;

  window.addEventListener('pagehide', () => {
    clearAwayTimer();
    broadcastInstantPresence(false);
    roomService.setVisibility(false);
  });
  window.addEventListener('pageshow', markReturned);
  window.addEventListener('focus', markReturned);
  window.addEventListener('pointerdown', markReturned, { passive: true });
  window.addEventListener('touchstart', markReturned, { passive: true });
}
