import { escapeHtml } from '../../shared/escape.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { allowanceMsFor, buildExitReportInBounds, getSessionStartMs } from './exit-report.ts';
import { computeAutoBreakIntervals, isInsideLessonSlots, parseHhMm, type LessonSlot } from './lesson-schedule.ts';
import { renderLeaderboardHtml } from './leaderboard-view.ts';
import { applyBatchRoomSettings, getRoomControlSettings } from './multi-room-control.ts';
import type { FeedEventType, RoomFeedItem, RoomState } from './types.ts';

const isLessonSlots = (v: unknown): v is LessonSlot[] =>
  Array.isArray(v) && v.every(x => !!x && typeof x === 'object' && typeof (x as LessonSlot).from === 'string' && typeof (x as LessonSlot).to === 'string');

let reportAllowanceMin = 5;
let current: RoomState;
let selfId = '';
let renderAllowance: ((v: number) => void) | undefined;
let breakMin = 10;
let lessonSlots: LessonSlot[] = readJson(StorageKeys.CLASSROOM_LESSON_SLOTS, isLessonSlots, []);
let settingsBound = false;
let lastStatsHtml = '';

const eventLabels: Record<FeedEventType, { text: string; icon: string; className: string }> = {
  JOIN: { text: 'sınıfa katıldı', icon: '🟢', className: 'row-success' },
  LEAVE: { text: 'sınıftan ayrıldı', icon: '🔴', className: 'row-danger' },
  AWAY: { text: 'sekmeyi arka plana aldı', icon: '🔴', className: 'row-danger' },
  RETURN: { text: 'sınıfa döndü', icon: '🟢', className: 'row-success' },
  OFFLINE: { text: 'bağlantısı kesildi', icon: '🔴', className: 'row-danger' },
  ONLINE: { text: 'bağlantısı geri geldi', icon: '🟢', className: 'row-success' },
  STREAK: { text: 'seri yaptı', icon: '🔥', className: 'row-success' },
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

function bindMinuteWheel(el: HTMLElement, getVal: () => number, onChange: (next: number) => void) {
  const render = (v: number) => {
    const prev = el.querySelector<HTMLElement>('[data-rw-prev]');
    const cur = el.querySelector<HTMLElement>('[data-rw-cur]');
    const next = el.querySelector<HTMLElement>('[data-rw-next]');
    if (prev) prev.textContent = v === 1 ? '∞' : v > 1 ? String(v - 1) : '';
    if (cur) cur.textContent = v === 0 ? '∞' : `${v} dk`;
    if (next) next.textContent = v < 120 ? String(v + 1) : '';
    el.dataset.val = String(v);
    el.setAttribute('aria-valuenow', String(v));
    el.setAttribute('aria-valuetext', v ? v + ' dakika' : 'Sınırsız');
  };
  const step = (delta: number) => {
    const next = Math.max(0, Math.min(120, getVal() + delta));
    if (next !== getVal()) { onChange(next); render(next); }
  };
  let startX = 0;
  let startVal = 0;
  let dragging = false;
  let moved = false;
  el.addEventListener('pointerdown', e => {
    dragging = true;
    moved = false;
    startX = e.clientX;
    startVal = getVal();
    if (e.target instanceof Element) e.target.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    const delta = Math.round((e.clientX - startX) / 14);
    if (delta) moved = true;
    const next = Math.max(0, Math.min(120, startVal + delta));
    if (next !== getVal()) { onChange(next); render(next); }
  });
  const stop = () => { dragging = false; };
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('wheel', e => { e.preventDefault(); step(e.deltaY > 0 ? -1 : 1); }, { passive: false });
  el.addEventListener('keydown', e => {
    if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(e.key)) return;
    e.preventDefault();
    step(e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1);
  });
  el.addEventListener('click', e => {
    if (moved) return;
    const t = e.target as HTMLElement | null;
    if (t?.hasAttribute('data-rw-prev')) step(-1);
    else if (t?.hasAttribute('data-rw-next')) step(1);
  });
  render(getVal());
  return render;
}

export function updateTeacherStats(state: RoomState, selfUserId = '', canKick = false): void {
  current = state;
  selfId = selfUserId;
  const list = document.getElementById('teacherStatsList');
  const now = Date.now();
  const saved = getRoomControlSettings(state.roomId);
  const effectiveResetAt = saved.reportResetAt ?? 0;
  reportAllowanceMin = saved.allowanceMin ?? 5;
  renderAllowance?.(reportAllowanceMin);
  const autoBreaks = computeAutoBreakIntervals(getSessionStartMs(state, now), now, lessonSlots);
  const batchBreak = saved.breakUntil && saved.breakUntil > effectiveResetAt
    ? [{ from: Math.max(effectiveResetAt, saved.breakUntil - 10 * 60_000), to: saved.breakUntil }]
    : [];
  const breaks = saved.breaks ?? [];
  const last = breaks.at(-1);
  const active = last && (last.to === null || last.to > now);
  const toggle = document.getElementById('btnWheelBreakToggle');
  if (toggle) toggle.textContent = active ? 'Dersi Başlat' : 'Başlat';
  const status = document.getElementById('roomBreakStatus');
  if (status) status.textContent = active
    ? (last.to ? `Teneffüs · ${Math.ceil((last.to - now) / 1000)} sn` : 'Teneffüs')
    : isInsideLessonSlots(now, lessonSlots) ? 'Ders devam ediyor' : 'Otomatik teneffüs';
  if (list && state.reportLoading) {
    lastStatsHtml = '';
    list.textContent = 'Çıkış süreleri hesaplanıyor…';
  } else if (list) {
    const rows = buildExitReportInBounds(state, effectiveResetAt, now, allowanceMsFor(reportAllowanceMin),
      true, [...breaks, ...batchBreak, ...autoBreaks]);
    const html = renderLeaderboardHtml(Object.values(state.studentStats), selfUserId, canKick, new Map(rows.map(r => [r.userId, r])));
    if (html !== lastStatsHtml || !list.firstChild) {
      lastStatsHtml = html;
      const open = new Set(Array.from(list.querySelectorAll<HTMLElement>('[data-student-id][open]'), el => el.dataset.studentId));
      list.innerHTML = html;
      list.querySelectorAll<HTMLDetailsElement>('[data-student-id]').forEach(el => { el.open = open.has(el.dataset.studentId); });
    }
  }
  if (!settingsBound && canKick) {
    const settingsBox = document.getElementById('roomTabContentSettings');
    if (settingsBox) {
      settingsBound = true;
      const allowWheel = document.getElementById('roomAllowanceWheel');
      const breakWheel = document.getElementById('roomBreakWheel');
      if (allowWheel) renderAllowance = bindMinuteWheel(allowWheel, () => reportAllowanceMin, v => {
        reportAllowanceMin = v;
        if (current.roomId) applyBatchRoomSettings([current.roomId], { allowanceMin: v });
        updateTeacherStats(current, selfId, true);
      });
      if (breakWheel) bindMinuteWheel(breakWheel, () => breakMin, v => { breakMin = v; });
      document.getElementById('btnResetReportWindow')?.addEventListener('click', () => {
        if (current.roomId) applyBatchRoomSettings([current.roomId], { reportResetAt: Date.now(), breakUntil: null });
        updateTeacherStats(current, selfId, true);
        const btn = document.getElementById('btnResetReportWindow');
        if (btn) {
          btn.textContent = 'Sıfırlandı ✓';
          setTimeout(() => { btn.textContent = 'Süreyi Sıfırla'; }, 1600);
        }
      });

      toggle?.addEventListener('click', () => {
        if (!current.roomId) return;
        const now = Date.now();
        const breaks = [...(getRoomControlSettings(current.roomId).breaks ?? [])];
        const last = breaks.at(-1);
        if (last && (last.to === null || last.to > now)) breaks[breaks.length - 1] = { from: last.from, to: now };
        else breaks.push({ from: now, to: breakMin ? now + breakMin * 60_000 : null });
        applyBatchRoomSettings([current.roomId], { breaks });
        updateTeacherStats(current, selfId, true);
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
        updateTeacherStats(current, selfId, true);
      });
      document.getElementById('btnAddLessonSlot')?.addEventListener('click', () => {
        const from = (document.getElementById('lessonSlotFrom') as HTMLInputElement | null)?.value || '';
        const to = (document.getElementById('lessonSlotTo') as HTMLInputElement | null)?.value || '';
        const a = parseHhMm(from); const b = parseHhMm(to);
        if (a === null || b === null || b <= a) return;
        lessonSlots = [...lessonSlots, { from, to }].sort((x, y) => (parseHhMm(x.from) ?? 0) - (parseHhMm(y.from) ?? 0));
        writeJson(StorageKeys.CLASSROOM_LESSON_SLOTS, lessonSlots);
        renderSlots();
        updateTeacherStats(current, selfId, true);
      });
    }
  }
}
