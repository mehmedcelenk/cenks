import { roomService } from './room-service.ts';

/** Odak/çıkış takibi (AWAY) aktif. */
export const FOCUS_TRACKING_ENABLED = true;

const AWAY_GRACE_MS = 2000;
const SHRINK_RATIO_THRESHOLD = 0.84;
const FOCUS_POLL_MS = 1500;

let initialized = false;
let awayTimer: ReturnType<typeof setTimeout> | null = null;
let focusPollTimer: ReturnType<typeof setInterval> | null = null;
let wakeLock: { release?: () => Promise<void> } | null = null;
let baselineHeight = 0;
let wasViewportShrunk = false;

function clearAwayTimer(): void {
  if (awayTimer) {
    clearTimeout(awayTimer);
    awayTimer = null;
  }
}

function stopFocusPoll(): void {
  if (focusPollTimer) {
    clearInterval(focusPollTimer);
    focusPollTimer = null;
  }
}

function isOwnTextInputFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
  return (el as HTMLElement).isContentEditable === true;
}

function currentViewportHeight(): number {
  if (typeof window === 'undefined') return 0;
  return window.visualViewport?.height || window.innerHeight || 0;
}

/**
 * Bölünmüş ekran veya uygulama dışı sanal klavye açılışını (bildirimden yanıtla / yüzen balon)
 * viewport yüksekliğindeki ani daralmayla yakalar.
 */
function isUnexpectedViewportShrink(): boolean {
  if (typeof window === 'undefined' || isOwnTextInputFocused()) return false;
  const vh = currentViewportHeight();
  if (vh <= 0) return false;
  if (vh > baselineHeight) baselineHeight = vh;
  const screenRef = typeof screen !== 'undefined' && screen.availHeight > 0
    ? Math.max(baselineHeight, Math.min(screen.availHeight, baselineHeight || screen.availHeight))
    : baselineHeight;
  if (screenRef <= 0) return false;
  return vh / screenRef < SHRINK_RATIO_THRESHOLD;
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

function isCurrentlyDistracted(): boolean {
  return document.hidden
    || (typeof document.hasFocus === 'function' && !document.hasFocus())
    || isUnexpectedViewportShrink();
}

function scheduleAway(): void {
  if (!FOCUS_TRACKING_ENABLED || !roomService.getState().roomId || awayTimer) return;
  awayTimer = setTimeout(() => {
    awayTimer = null;
    if (isCurrentlyDistracted()) roomService.setVisibility(false);
  }, AWAY_GRACE_MS);
}

function markReturned(): void {
  if (isUnexpectedViewportShrink()) {
    scheduleAway();
    return;
  }
  clearAwayTimer();
  if (!document.hidden) {
    if (FOCUS_TRACKING_ENABLED) roomService.setVisibility(true);
    void syncWakeLock(Boolean(roomService.getState().roomId));
  }
}

function handleViewportResize(): void {
  if (!FOCUS_TRACKING_ENABLED || !roomService.getState().roomId) return;
  const shrunk = isUnexpectedViewportShrink();
  if (shrunk) {
    wasViewportShrunk = true;
    scheduleAway();
    return;
  }
  const recoveredFromShrink = wasViewportShrunk;
  wasViewportShrunk = false;
  if (!document.hidden && (recoveredFromShrink || !isCurrentlyDistracted())) {
    markReturned();
  }
}

function syncFocusPoll(active: boolean): void {
  if (!active || !FOCUS_TRACKING_ENABLED) {
    stopFocusPoll();
    return;
  }
  if (focusPollTimer) return;
  focusPollTimer = setInterval(() => {
    if (!roomService.getState().roomId) {
      stopFocusPoll();
      return;
    }
    if (isCurrentlyDistracted()) {
      wasViewportShrunk = wasViewportShrunk || isUnexpectedViewportShrink();
      scheduleAway();
    } else {
      wasViewportShrunk = false;
      markReturned();
    }
  }, FOCUS_POLL_MS);
}

/**
 * Görünürlük, pencere odağı, bölünmüş ekran / dış klavye ve WakeLock takibi.
 */
export function initFocusTracker(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  baselineHeight = currentViewportHeight();

  roomService.subscribe(room => {
    const inRoom = Boolean(room.roomId);
    if (!inRoom) {
      clearAwayTimer();
      wasViewportShrunk = false;
    } else {
      baselineHeight = Math.max(baselineHeight, currentViewportHeight());
    }
    syncFocusPoll(inRoom);
    void syncWakeLock(inRoom);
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
  window.addEventListener('resize', handleViewportResize);
  window.visualViewport?.addEventListener('resize', handleViewportResize);
  window.addEventListener('touchstart', () => {
    if (!document.hidden && !isUnexpectedViewportShrink()) markReturned();
  }, { passive: true });
}
