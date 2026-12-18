import { X } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { DEFAULT_ALLOWANCE_MIN, type BreakInterval } from './exit-report.ts';
import { parseHhMm, type LessonSlot } from './lesson-schedule.ts';
import { getMonitor } from './room-monitor.ts';
import { applyBatchRoomSettings } from './multi-room-control.ts';

const isLessonSlots = (v: unknown): v is LessonSlot[] =>
  Array.isArray(v) && v.every(x => !!x && typeof x === 'object' && typeof (x as LessonSlot).from === 'string' && typeof (x as LessonSlot).to === 'string');

export interface TeacherControlState {
  allowanceMin: number;
  reportResetAt: number;
  breakMin: number;
  breakIntervals: BreakInterval[];
  lessonSlots: LessonSlot[];
  breakActive: boolean;
}

const controlState: TeacherControlState = {
  allowanceMin: DEFAULT_ALLOWANCE_MIN,
  reportResetAt: 0,
  breakMin: 10,
  breakIntervals: [],
  lessonSlots: readJson(StorageKeys.CLASSROOM_LESSON_SLOTS, isLessonSlots, []),
  breakActive: false,
};

let breakEndTimer: ReturnType<typeof setTimeout> | null = null;
let breakTickTimer: ReturnType<typeof setInterval> | null = null;
let boundPanel: HTMLElement | null = null;
let activeRoomId: string | undefined;
let refreshStats = () => {};
let paintAllowance: ((value: number) => void) | undefined;

export function switchTeacherRoom(id: string | undefined): void {
  if (id === activeRoomId) return;
  activeRoomId = id;
  if (breakEndTimer) clearTimeout(breakEndTimer);
  if (breakTickTimer) clearInterval(breakTickTimer);
  breakEndTimer = breakTickTimer = null;
  controlState.breakActive = false;
  controlState.breakIntervals = [];
  controlState.reportResetAt = 0;
  refreshStats = () => {};
  const button = document.getElementById('btnWheelBreakToggle');
  const status = document.getElementById('roomBreakStatus');
  if (button) button.textContent = 'Başlat';
  if (status) status.textContent = 'Ders devam ediyor';
}

export function getTeacherControlState(): Readonly<TeacherControlState> {
  return controlState;
}

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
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
  if (el.id === 'roomAllowanceWheel') paintAllowance = render;
  render(getVal());
}

function bindBreakControls(onRefresh: () => void): void {
  const toggleBtn = document.getElementById('btnWheelBreakToggle');
  const statusEl = document.getElementById('roomBreakStatus');
  const stopBreak = () => {
    controlState.breakActive = false;
    if (breakEndTimer) { clearTimeout(breakEndTimer); breakEndTimer = null; }
    if (breakTickTimer) { clearInterval(breakTickTimer); breakTickTimer = null; }
    const last = controlState.breakIntervals[controlState.breakIntervals.length - 1];
    if (last && (last.to === null || last.to > Date.now())) {
      controlState.breakIntervals = [...controlState.breakIntervals.slice(0, -1), { from: last.from, to: Date.now() }];
    }
    if (activeRoomId) applyBatchRoomSettings([activeRoomId], { breakIntervals: controlState.breakIntervals });
    if (toggleBtn) toggleBtn.textContent = 'Başlat';
    if (statusEl) statusEl.textContent = 'Ders devam ediyor';
    onRefresh();
  };
  toggleBtn?.addEventListener('click', () => {
    if (controlState.breakActive) { stopBreak(); return; }
    controlState.breakActive = true;
    const now = Date.now();
    const endAt = controlState.breakMin > 0 ? now + controlState.breakMin * 60_000 : null;
    controlState.breakIntervals = [...controlState.breakIntervals, { from: now, to: endAt }];
    if (activeRoomId) applyBatchRoomSettings([activeRoomId], { breakIntervals: controlState.breakIntervals });
    if (toggleBtn) toggleBtn.textContent = 'Dersi Başlat';
    const tick = () => {
      if (!statusEl) return;
      statusEl.textContent = endAt ? `Teneffüs · ${fmtClock(endAt - Date.now())}` : `Teneffüs · ${fmtClock(Date.now() - now)}`;
    };
    tick();
    breakTickTimer = setInterval(tick, 1000);
    if (endAt) breakEndTimer = setTimeout(stopBreak, controlState.breakMin * 60_000);
    onRefresh();
  });
}

let repaintSlots = () => {};

function bindLessonSlotControls(onRefresh: () => void): void {
  const slotsList = document.getElementById('lessonSlotsList');
  const renderSlots = () => {
    if (!slotsList) return;
    slotsList.innerHTML = controlState.lessonSlots.map((s, i) =>
      `<span class="room-slot-chip">${escapeHtml(s.from)}–${escapeHtml(s.to)}<button type="button" class="room-slot-chip-del" data-del-slot="${i}" aria-label="Sil">${lucideIcon(X, 12)}</button></span>`,
    ).join('');
  };
  repaintSlots = renderSlots;
  renderSlots();
  slotsList?.addEventListener('click', e => {
    const del = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-del-slot]');
    if (!del) return;
    controlState.lessonSlots = controlState.lessonSlots.filter((_, idx) => idx !== Number(del.dataset.delSlot));
    if (activeRoomId) applyBatchRoomSettings([activeRoomId], { lessonSlots: controlState.lessonSlots });
    writeJson(StorageKeys.CLASSROOM_LESSON_SLOTS, controlState.lessonSlots);
    renderSlots();
    onRefresh();
  });
  document.getElementById('btnAddLessonSlot')?.addEventListener('click', () => {
    const from = (document.getElementById('lessonSlotFrom') as HTMLInputElement | null)?.value || '';
    const to = (document.getElementById('lessonSlotTo') as HTMLInputElement | null)?.value || '';
    const a = parseHhMm(from);
    const b = parseHhMm(to);
    if (a === null || b === null || b <= a) return;
    controlState.lessonSlots = [...controlState.lessonSlots, { from, to }].sort(
      (x, y) => (parseHhMm(x.from) ?? 0) - (parseHhMm(y.from) ?? 0),
    );
    if (activeRoomId) applyBatchRoomSettings([activeRoomId], { lessonSlots: controlState.lessonSlots });
    writeJson(StorageKeys.CLASSROOM_LESSON_SLOTS, controlState.lessonSlots);
    renderSlots();
    onRefresh();
  });
}

export function bindTeacherSettingsOnce(roomId: string | undefined, allowance: number, refresh: () => void): void {
  const panel = document.getElementById('roomTabContentSettings');
  if (!panel) return;
  activeRoomId = roomId;
  refreshStats = refresh;
  controlState.allowanceMin = allowance;
  const settings = roomId && getMonitor(roomId)?.settings;
  if (settings) {
    const slots = settings.lessonSlots ?? [];
    if (JSON.stringify(slots) !== JSON.stringify(controlState.lessonSlots)) {
      controlState.lessonSlots = slots;
      repaintSlots();
    }
    controlState.breakIntervals = settings.breakIntervals ?? [];
    const last = controlState.breakIntervals.at(-1);
    const active = Boolean(last && (last.to === null || last.to > Date.now()));
    if (active !== controlState.breakActive) {
      controlState.breakActive = active;
      if (breakEndTimer) clearTimeout(breakEndTimer);
      if (breakTickTimer) clearInterval(breakTickTimer);
      const button = document.getElementById('btnWheelBreakToggle');
      const status = document.getElementById('roomBreakStatus');
      if (button) button.textContent = active ? 'Dersi Başlat' : 'Başlat';
      if (status) status.textContent = active ? 'Teneffüs' : 'Ders devam ediyor';
    }
  }
  if (boundPanel === panel) {
    paintAllowance?.(allowance);
    return;
  }
  boundPanel = panel;
  const onRefresh = () => refreshStats();

  const allowWheel = document.getElementById('roomAllowanceWheel');
  const breakWheel = document.getElementById('roomBreakWheel');
  if (allowWheel) {
    bindMinuteWheel(allowWheel, () => controlState.allowanceMin, v => {
      controlState.allowanceMin = v;
      if (activeRoomId) applyBatchRoomSettings([activeRoomId], { allowanceMin: v });
      onRefresh();
    });
  }
  if (breakWheel) {
    bindMinuteWheel(breakWheel, () => controlState.breakMin, v => { controlState.breakMin = v; });
  }
  document.getElementById('btnResetReportWindow')?.addEventListener('click', () => {
    controlState.reportResetAt = Date.now();
    controlState.breakIntervals = [];
    if (activeRoomId) applyBatchRoomSettings([activeRoomId], { reportResetAt: controlState.reportResetAt, breakUntil: null, breakIntervals: [] });
    onRefresh();
    const btn = document.getElementById('btnResetReportWindow');
    if (btn) {
      btn.textContent = 'Sıfırlandı ✓';
      setTimeout(() => { btn.textContent = 'Süreyi Sıfırla'; }, 1600);
    }
  });
  bindBreakControls(onRefresh);
  bindLessonSlotControls(onRefresh);
}
