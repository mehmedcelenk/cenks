import { escapeHtml } from '../../shared/escape.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { buildExitReportInBounds, type BreakInterval } from './exit-report.ts';
import { renderLeaderboardHtml } from './leaderboard-view.ts';
import type { FeedEventType, RoomFeedItem, RoomState } from './types.ts';

let reportAllowanceMin = 15;
let breakMin = 10;
let breakIntervals: BreakInterval[] = [];
let breakEndTimer: ReturnType<typeof setTimeout> | null = null;
let breakTickTimer: ReturnType<typeof setInterval> | null = null;
let breakActive = false;
let settingsBound = false;

const eventLabels: Record<FeedEventType, { text: string; icon: string; className: string }> = {
  JOIN: { text: 'sınıfa katıldı', icon: '🟢', className: 'row-success' },
  LEAVE: { text: 'sınıftan ayrıldı', icon: '🔴', className: 'row-danger' },
  AWAY: { text: 'sınıftan ayrıldı', icon: '🔴', className: 'row-danger' },
  RETURN: { text: 'sınıfa döndü', icon: '🟢', className: 'row-success' },
  OFFLINE: { text: 'sınıftan ayrıldı', icon: '🔴', className: 'row-danger' },
  ONLINE: { text: 'sınıfa döndü', icon: '🟢', className: 'row-success' },
  STREAK: { text: 'seri yaptı', icon: '🔥', className: 'row-success' },
  IDLE: { text: 'hareketsiz kaldı', icon: '🟡', className: 'row-warning' },
  ACTIVE: { text: 'etkileşime döndü', icon: '🟢', className: 'row-success' },
};

export function updateTeacherFeed(state: RoomState): void {
  const list = document.getElementById('teacherExitLogsList');
  if (!list) return;
  if (!state.feedItems.length) {
    list.innerHTML = '<div class="exit-log-empty">Henüz bir bildirim yok.</div>';
    return;
  }
  const clearBar = `
    <div class="exit-log-toolbar">
      <span class="exit-log-count">${state.feedItems.length} bildirim</span>
      <button type="button" class="exit-log-clear-btn" data-action="room-clear-feed">Tümünü Temizle</button>
    </div>
  `;
  list.innerHTML = clearBar + [...state.feedItems].reverse().map(renderFeedRow).join('');
}

function renderFeedRow(item: RoomFeedItem): string {
  const label = eventLabels[item.type];
  const time = new Date(item.timestamp).toLocaleTimeString('tr-TR');
  const statusText = item.type === 'STREAK' && item.streak ? `${item.streak}'li seri yaptı` : label.text;
  const id = escapeHtml(item.id);
  const visibleName = formatVisibleRoomName(item.studentName, true);
  return `<div class="exit-log-row ${label.className}" data-event-id="${id}">
    <span aria-hidden="true">${label.icon}</span>
    <span class="exit-log-name">${escapeHtml(visibleName)}</span>
    <span class="exit-log-status">${escapeHtml(statusText)}</span>
    <time class="exit-log-time">${escapeHtml(time)}</time>
    <button type="button" class="exit-log-dismiss-btn" data-action="room-dismiss-feed" data-dismiss-id="${id}" aria-label="Bildirimi sil" title="Bildirimi sil">×</button>
  </div>`;
}

function bindMinuteWheel(el: HTMLElement, getVal: () => number, onChange: (next: number) => void): void {
  const render = (v: number) => {
    const prev = el.querySelector<HTMLElement>('[data-rw-prev]');
    const cur = el.querySelector<HTMLElement>('[data-rw-cur]');
    const next = el.querySelector<HTMLElement>('[data-rw-next]');
    if (prev) prev.textContent = v > 0 ? String(v - 1) : '';
    if (cur) cur.textContent = v === 0 ? '∞' : `${v} dk`;
    if (next) next.textContent = v < 120 ? String(v + 1) : '';
    el.setAttribute('aria-valuenow', String(v));
  };
  const step = (delta: number) => {
    const next = Math.max(0, Math.min(120, getVal() + delta));
    if (next !== getVal()) { onChange(next); render(next); }
  };
  let startX = 0;
  let startVal = 0;
  let dragging = false;
  el.addEventListener('pointerdown', e => {
    dragging = true;
    startX = e.clientX;
    startVal = getVal();
    el.setPointerCapture?.(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    const delta = Math.round((e.clientX - startX) / 14);
    const next = Math.max(0, Math.min(120, startVal + delta));
    if (next !== getVal()) { onChange(next); render(next); }
  });
  const stop = (e: PointerEvent) => { if (dragging) { dragging = false; el.releasePointerCapture?.(e.pointerId); } };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('wheel', e => { e.preventDefault(); step(e.deltaY > 0 ? -1 : 1); }, { passive: false });
  el.addEventListener('click', e => {
    const t = e.target as HTMLElement | null;
    if (t?.hasAttribute('data-rw-prev')) step(-1);
    else if (t?.hasAttribute('data-rw-next')) step(1);
  });
  render(getVal());
}

export function updateTeacherStats(state: RoomState, selfUserId = '', canKick = false): void {
  const list = document.getElementById('teacherStatsList');
  const rows = buildExitReportInBounds(state, 0, Date.now(), Math.max(1, reportAllowanceMin) * 60_000, true, breakIntervals);
  const reportMap = new Map(rows.map(r => [r.userId, r]));
  if (list) list.innerHTML = renderLeaderboardHtml(Object.values(state.studentStats), selfUserId, canKick, reportMap);

  if (!settingsBound) {
    const settingsBox = document.getElementById('roomTabContentSettings');
    if (settingsBox) {
      settingsBound = true;
      const allowWheel = document.getElementById('roomAllowanceWheel');
      const breakWheel = document.getElementById('roomBreakWheel');
      if (allowWheel) bindMinuteWheel(allowWheel, () => reportAllowanceMin, v => { reportAllowanceMin = v; updateTeacherStats(state, selfUserId, canKick); });
      if (breakWheel) bindMinuteWheel(breakWheel, () => breakMin, v => { breakMin = v; });

      const toggleBtn = document.getElementById('btnWheelBreakToggle');
      const statusEl = document.getElementById('roomBreakStatus');
      const fmtClock = (ms: number): string => {
        const s = Math.max(0, Math.ceil(ms / 1000));
        return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
      };
      const stopBreak = () => {
        breakActive = false;
        if (breakEndTimer) { clearTimeout(breakEndTimer); breakEndTimer = null; }
        if (breakTickTimer) { clearInterval(breakTickTimer); breakTickTimer = null; }
        const last = breakIntervals[breakIntervals.length - 1];
        if (last && last.to === null) breakIntervals = [...breakIntervals.slice(0, -1), { from: last.from, to: Date.now() }];
        if (toggleBtn) toggleBtn.textContent = 'Başlat';
        if (statusEl) statusEl.textContent = 'Ders devam ediyor';
        updateTeacherStats(state, selfUserId, canKick);
      };
      toggleBtn?.addEventListener('click', () => {
        if (breakActive) { stopBreak(); return; }
        breakActive = true;
        const now = Date.now();
        const endAt = breakMin > 0 ? now + breakMin * 60_000 : null;
        breakIntervals = [...breakIntervals, { from: now, to: endAt }];
        if (toggleBtn) toggleBtn.textContent = 'Dersi Başlat';
        const tick = () => {
          if (!statusEl) return;
          statusEl.textContent = endAt ? `☕ Teneffüs: ${fmtClock(endAt - Date.now())} kaldı` : `☕ Teneffüs · ${fmtClock(Date.now() - now)}`;
        };
        tick();
        breakTickTimer = setInterval(tick, 1000);
        if (endAt) breakEndTimer = setTimeout(stopBreak, breakMin * 60_000);
        updateTeacherStats(state, selfUserId, canKick);
      });
    }
  }
}
