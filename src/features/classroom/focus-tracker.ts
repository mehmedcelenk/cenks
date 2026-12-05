import { roomService } from './room-service.ts';

/** MVP'de odak/çıkış takibi (AWAY) devre dışıdır; tek satırla tekrar açılabilir. */
export const FOCUS_TRACKING_ENABLED = false;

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
    const lost = document.hidden || (typeof document.hasFocus === 'function' && !document.hasFocus());
    if (lost) roomService.setVisibility(false);
  }, AWAY_GRACE_MS);
}

function markReturned(): void {
  clearAwayTimer();
  if (!document.hidden) {
    if (FOCUS_TRACKING_ENABLED) roomService.setVisibility(true);
    void syncWakeLock(Boolean(roomService.getState().roomId));
  }
}

/**
 * Görünürlük, pencere odağı ve WakeLock takibi:
 * - FOCUS_TRACKING_ENABLED = false iken yalnızca WakeLock çalışır, AWAY bildirimi kapalıdır.
 * - Açıldığında 2 sn toleranslı visibilitychange / blur / pagehide takibi devreye girer.
 */
export function initFocusTracker(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  roomService.subscribe(room => {
    if (!room.roomId) clearAwayTimer();
    void syncWakeLock(Boolean(room.roomId));
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) scheduleAway();
    else markReturned();
  });

  if (!FOCUS_TRACKING_ENABLED) return;

  window.addEventListener('pagehide', () => {
    clearAwayTimer();
    roomService.setVisibility(false);
  });
  window.addEventListener('pageshow', markReturned);
  window.addEventListener('blur', () => {
    if (!document.hidden) scheduleAway();
  });
  window.addEventListener('focus', markReturned);
}
