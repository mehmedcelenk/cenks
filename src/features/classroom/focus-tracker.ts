import { broadcastInstantPresence, broadcastStudentIdle } from './room-presence-realtime.ts';
import { roomService } from './room-service.ts';

/** Odak/çıkış ve hareketsizlik (IDLE) takibi. */
export const FOCUS_TRACKING_ENABLED = true;

const IDLE_THRESHOLD_MS = 5 * 60 * 1000;
const IDLE_CHECK_MS = 15_000;

let initialized = false;
let wakeLock: { release?: () => Promise<void> } | null = null;
let lastInteractionAt = Date.now();
let isIdle = false;
let isAway = false;
let idleTimer: ReturnType<typeof setInterval> | null = null;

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
  if (!FOCUS_TRACKING_ENABLED || !roomService.getState().roomId || isAway) return;
  isAway = true;
  broadcastInstantPresence(false);
  roomService.setVisibility(false);
}

function recordInteraction(): void {
  lastInteractionAt = Date.now();
  if (isIdle && roomService.getState().roomId) {
    isIdle = false;
    broadcastStudentIdle(false, 0);
  }
}

function markReturned(): void {
  recordInteraction();
  if (!document.hidden && roomService.getState().roomId) {
    if (FOCUS_TRACKING_ENABLED && isAway) {
      isAway = false;
      broadcastInstantPresence(true);
      roomService.setVisibility(true);
    }
    void syncWakeLock(true);
  }
}

function checkIdle(): void {
  const room = roomService.getState();
  if (!FOCUS_TRACKING_ENABLED || !room.roomId || room.isHost || document.hidden) return;
  const idleMs = Date.now() - lastInteractionAt;
  if (idleMs >= IDLE_THRESHOLD_MS) {
    isIdle = true;
    broadcastStudentIdle(true, idleMs);
  }
}

export function initFocusTracker(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  let currentRoom: string | null = null;
  roomService.subscribe(room => {
    // Sunucudan gelen rutin güncelleme öğrenci etkileşimi değildir.
    if (room.roomId === currentRoom) return;
    currentRoom = room.roomId;
    isIdle = false;
    isAway = Boolean(currentRoom && document.hidden);
    lastInteractionAt = Date.now();
    void syncWakeLock(Boolean(currentRoom));
  });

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
  window.addEventListener('pointerdown', markReturned, { passive: true });
  window.addEventListener('touchstart', markReturned, { passive: true });
  window.addEventListener('keydown', recordInteraction, { passive: true });
  window.addEventListener('scroll', recordInteraction, { passive: true, capture: true });

  if (typeof window !== 'undefined' && !idleTimer) {
    idleTimer = setInterval(checkIdle, IDLE_CHECK_MS);
    (idleTimer as unknown as { unref?: () => void }).unref?.();
  }
}
