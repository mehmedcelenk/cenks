import { escapeHtml } from '../../shared/escape.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { renderExitReportHtml, type BreakInterval } from './exit-report.ts';
import { renderLeaderboardHtml } from './leaderboard-view.ts';
import type { FeedEventType, RoomFeedItem, RoomState } from './types.ts';

const REPORT_REFRESH_MS = 60_000;
let activeReportRange = 'all';
let reportAllowanceMin = 15;
let breakIntervals: BreakInterval[] = [];
let breakEndTimer: ReturnType<typeof setTimeout> | null = null;
let lastReportRenderAt = 0;
let lastReportRoomId: string | null = null;
let reportClickBound = false;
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
  const statusText = item.type === 'STREAK' && item.streak
    ? `${item.streak}'li seri yaptı`
    : label.text;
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

function renderReportNow(state: RoomState, reportList: HTMLElement): void {
  const openIds = new Set<string>();
  reportList.querySelectorAll<HTMLDetailsElement>('details[open][data-report-user]').forEach(el => {
    const uid = el.dataset.reportUser;
    if (uid) openIds.add(uid);
  });
  reportList.innerHTML = renderExitReportHtml(state, Date.now(), {
    range: activeReportRange,
    openIds,
    allowanceMs: reportAllowanceMin * 60_000,
    breaks: breakIntervals,
  });
  lastReportRenderAt = Date.now();
  lastReportRoomId = state.roomId;
}

export function updateTeacherStats(state: RoomState, selfUserId = '', canKick = false, forceReport = false): void {
  const list = document.getElementById('teacherStatsList');
  if (list) list.innerHTML = renderLeaderboardHtml(Object.values(state.studentStats), selfUserId, canKick);

  const reportList = document.getElementById('teacherReportList');
  if (!reportList) return;
  if (!reportClickBound) {
    reportClickBound = true;
    reportList.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-report-range]');
      if (!btn?.dataset.reportRange) return;
      activeReportRange = btn.dataset.reportRange;
      renderReportNow(state, reportList);
    });
  }
  if (!settingsBound) {
    const settingsBox = document.getElementById('roomTabContentSettings');
    if (settingsBox) {
      settingsBound = true;
      settingsBox.addEventListener('input', (e) => {
        const el = e.target as HTMLInputElement | null;
        if (el?.id === 'roomAllowanceSlider') {
          reportAllowanceMin = Math.max(1, Number(el.value) || 15);
          const lbl = document.getElementById('roomAllowanceVal');
          if (lbl) lbl.textContent = `${reportAllowanceMin} dk`;
          renderReportNow(state, reportList);
        } else if (el?.id === 'roomBreakSlider') {
          const mins = Math.max(5, Number(el.value) || 15);
          const lbl = document.getElementById('roomBreakMinVal');
          const btn = document.getElementById('btnTimedBreak');
          if (lbl) lbl.textContent = `${mins} dk`;
          if (btn) { btn.dataset.breakMin = String(mins); btn.textContent = `${mins} dk Başlat`; }
        }
      });
      settingsBox.addEventListener('click', (e) => {
        const breakBtn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-break-action]');
        if (!breakBtn?.dataset.breakAction) return;
        const action = breakBtn.dataset.breakAction;
        const statusEl = document.getElementById('roomBreakStatus');
        const endBtn = settingsBox.querySelector<HTMLButtonElement>('[data-break-action="end"]');
        const stopBreak = () => {
          if (breakEndTimer) { clearTimeout(breakEndTimer); breakEndTimer = null; }
          const last = breakIntervals[breakIntervals.length - 1];
          if (last && last.to === null) breakIntervals = [...breakIntervals.slice(0, -1), { from: last.from, to: Date.now() }];
          if (endBtn) endBtn.hidden = true;
          if (statusEl) statusEl.textContent = 'Ders devam ediyor. Teneffüs süresince talebeden süre düşülmez.';
          renderReportNow(state, reportList);
        };
        if (action === 'end') { stopBreak(); return; }
        if (breakEndTimer) { clearTimeout(breakEndTimer); breakEndTimer = null; }
        const now = Date.now();
        const mins = Number(breakBtn.dataset.breakMin) || 0;
        breakIntervals = [...breakIntervals, { from: now, to: mins > 0 ? now + mins * 60_000 : null }];
        if (endBtn) endBtn.hidden = false;
        if (statusEl) statusEl.textContent = mins > 0 ? `☕ ${mins} dk teneffüs aktif — talebeden süre düşülmüyor.` : '☕ Teneffüs aktif — "Dersi Başlat" diyene kadar süre düşülmez.';
        if (mins > 0) breakEndTimer = setTimeout(stopBreak, mins * 60_000);
        renderReportNow(state, reportList);
      });
    }
  }
  const now = Date.now();
  const roomChanged = state.roomId !== lastReportRoomId;
  if (forceReport || roomChanged || !reportList.innerHTML || now - lastReportRenderAt >= REPORT_REFRESH_MS) {
    renderReportNow(state, reportList);
  }
}
