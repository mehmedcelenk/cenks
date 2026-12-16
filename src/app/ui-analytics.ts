const counts = new Map<string, number>();
let bound = false;
let lastFlushAt = 0;
const VISIBILITY_FLUSH_COOLDOWN_MS = 15_000;

export function flushUiAnalytics(force = true): void {
  if (counts.size === 0 || typeof navigator === 'undefined') return;
  const now = Date.now();
  if (!force && now - lastFlushAt < VISIBILITY_FLUSH_COOLDOWN_MS) return;
  lastFlushAt = now;
  const events: Record<string, number> = {};
  for (const [k, v] of counts.entries()) events[k] = v;
  counts.clear();
  const payload = JSON.stringify({ events });
  if (typeof navigator.sendBeacon === 'function') {
    navigator.sendBeacon('/api/ui-events', new Blob([payload], { type: 'application/json' }));
  } else {
    void fetch('/api/ui-events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  }
}

export function trackUiAction(action: string): void {
  if (!action || typeof document === 'undefined') return;
  counts.set(action, (counts.get(action) ?? 0) + 1);
  if (!bound) {
    bound = true;
    document.addEventListener?.('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushUiAnalytics(false);
    });
    if (typeof window !== 'undefined') window.addEventListener?.('pagehide', () => flushUiAnalytics(true));
  }
}
