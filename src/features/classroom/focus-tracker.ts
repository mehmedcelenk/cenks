import { broadcastInstantPresence } from './room-presence-realtime.ts';
import { roomService } from './room-service.ts';

/** Sekme görünürlüğü ve ekran kilidi. */
export const FOCUS_TRACKING_ENABLED = true;

let initialized = false;
let wakeLock: { release?: () => Promise<void> } | null = null;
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

/**
 * Android Chrome/WebView arka plana geçer geçmez JS zamanlayıcılarını dondurduğu için
 * setTimeout beklemek yerine keepalive isteğini ANINDA göndeririz; 3 sn altı kazara
 * çıkışlar rapor katmanında filtrelenir.
 */
function markAwayImmediate(): void {
  if (!FOCUS_TRACKING_ENABLED || !roomService.getState().roomId) return;
  broadcastInstantPresence(false);
  roomService.setVisibility(false);
}

function markReturned(): void {
  if (!document.hidden && roomService.getState().roomId) {
    if (FOCUS_TRACKING_ENABLED) {
      broadcastInstantPresence(true);
      roomService.setVisibility(true);
    }
    void syncWakeLock(true);
  }
}

export function initFocusTracker(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  roomService.subscribe(room => { void syncWakeLock(Boolean(room.roomId)); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) markAwayImmediate();
    else markReturned();
  });

  if (!FOCUS_TRACKING_ENABLED) return;

  document.addEventListener('freeze', markAwayImmediate);
  document.addEventListener('resume', markReturned);
  window.addEventListener('pagehide', markAwayImmediate);
  window.addEventListener('pageshow', markReturned);
  window.addEventListener('focus', markReturned);
}
