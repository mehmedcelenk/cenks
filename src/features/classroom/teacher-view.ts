import { escapeHtml } from '../../shared/escape.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { buildExitReportInBounds, getSessionStartMs, type BreakInterval } from './exit-report.ts';
import { computeAutoBreakIntervals, isInsideLessonSlots, parseHhMm, type LessonSlot } from './lesson-schedule.ts';
import { renderLeaderboardHtml } from './leaderboard-view.ts';
import { applyBatchRoomSettings, getRoomControlSettings } from './multi-room-control.ts';
import type { FeedEventType, RoomFeedItem, RoomState } from './types.ts';

const isLessonSlots = (v: unknown): v is LessonSlot[] =>
  Array.isArray(v) && v.every(x => !!x && typeof x === 'object' && typeof (x as LessonSlot).from === 'string' && typeof (x as LessonSlot).to === 'string');

let reportAllowanceMin = 15;
let reportResetAt = 0;
let breakMin = 10;
let breakIntervals: BreakInterval[] = [];
let lessonSlots: LessonSlot[] = readJson(StorageKeys.CLASSROOM_LESSON_SLOTS, isLessonSlots, []);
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
  const now = Date.now();
  const saved = getRoomControlSettings(state.roomId);
  const effectiveResetAt = Math.max(reportResetAt, saved.reportResetAt ?? 0);
  const effectiveAllowance = saved.allowanceMin ?? reportAllowanceMin;
  const autoBreaks = computeAutoBreakIntervals(getSessionStartMs(state, now), now, lessonSlots);
  const batchBreak: BreakInterval[] = saved.breakUntil && saved.breakUntil > effectiveResetAt
    ? [{ from: Math.max(effectiveResetAt, saved.breakUntil - 10 * 60_000), to: saved.breakUntil }]
    : [];
  const allBreaks = [...breakIntervals, ...batchBreak, ...autoBreaks];
  const rows = buildExitReportInBounds(state, effectiveResetAt, now, Math.max(1, effectiveAllowance) * 60_000, true, allBreaks);
  const reportMap = new Map(rows.map(r => [r.userId, r]));
  if (list) list.innerHTML = renderLeaderboardHtml(Object.values(state.studentStats), selfUserId, canKick, reportMap);
  if (!breakActive && lessonSlots.length > 0) {
    const statusEl = document.getElementById('roomBreakStatus');
    if (statusEl) statusEl.textContent = isInsideLessonSlots(now, lessonSlots) ? 'Ders saatinde' : 'Otomatik teneffüs';
  }
  if (!settingsBound && canKick) {
    const settingsBox = document.getElementById('roomTabContentSettings');
    if (settingsBox) {
      settingsBound = true;
      const allowWheel = document.getElementById('roomAllowanceWheel');
      const breakWheel = document.getElementById('roomBreakWheel');
      if (allowWheel) bindMinuteWheel(allowWheel, () => reportAllowanceMin, v => {
        reportAllowanceMin = v;
        if (state.roomId) applyBatchRoomSettings([state.roomId], { allowanceMin: v });
        updateTeacherStats(state, selfUserId, canKick);
      });
      if (breakWheel) bindMinuteWheel(breakWheel, () => breakMin, v => { breakMin = v; });
      document.getElementById('btnResetReportWindow')?.addEventListener('click', () => {
        reportResetAt = Date.now();
        breakIntervals = [];
        if (state.roomId) applyBatchRoomSettings([state.roomId], { reportResetAt, breakUntil: null });
        updateTeacherStats(state, selfUserId, canKick);
        const btn = document.getElementById('btnResetReportWindow');
        if (btn) {
          btn.textContent = 'Sıfırlandı ✓';
          setTimeout(() => { btn.textContent = 'Süreyi Sıfırla'; }, 1600);
        }
      });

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
          statusEl.textContent = endAt ? `Teneffüs · ${fmtClock(endAt - Date.now())}` : `Teneffüs · ${fmtClock(Date.now() - now)}`;
        };
        tick();
        breakTickTimer = setInterval(tick, 1000);
        if (endAt) breakEndTimer = setTimeout(stopBreak, breakMin * 60_000);
        updateTeacherStats(state, selfUserId, canKick);
      });

      const slotsList = document.getElementById('lessonSlotsList');
      const renderSlots = () => {
        if (!slotsList) return;
        slotsList.innerHTML = lessonSlots.map((s, i) => `<span class="room-slot-chip">${escapeHtml(s.from)}–${escapeHtml(s.to)}<button type="button" class="room-slot-chip-del" data-del-slot="${i}" aria-label="Sil"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></span>`).join('');
      };
      renderSlots();
      slotsList?.addEventListener('click', e => {
        const del = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-del-slot]');
        if (!del) return;
        lessonSlots = lessonSlots.filter((_, idx) => idx !== Number(del.dataset.delSlot));
        writeJson(StorageKeys.CLASSROOM_LESSON_SLOTS, lessonSlots);
        renderSlots();
        updateTeacherStats(state, selfUserId, canKick);
      });
      document.getElementById('btnAddLessonSlot')?.addEventListener('click', () => {
        const from = (document.getElementById('lessonSlotFrom') as HTMLInputElement | null)?.value || '';
        const to = (document.getElementById('lessonSlotTo') as HTMLInputElement | null)?.value || '';
        const a = parseHhMm(from); const b = parseHhMm(to);
        if (a === null || b === null || b <= a) return;
        lessonSlots = [...lessonSlots, { from, to }].sort((x, y) => (parseHhMm(x.from) ?? 0) - (parseHhMm(y.from) ?? 0));
        writeJson(StorageKeys.CLASSROOM_LESSON_SLOTS, lessonSlots);
        renderSlots();
        updateTeacherStats(state, selfUserId, canKick);
      });
    }
  }
}
