import { buildExitReportInBounds, getAllowanceMs, DEFAULT_ALLOWANCE_MIN, getSessionStartMs, type BreakInterval } from './exit-report.ts';
import { sharedReport } from './room-monitor.ts';
import { filterAttendance } from './attendance.ts';
import { renderFeedRowHtml } from './feed-meta.ts';
import { computeAutoBreakIntervals, isInsideLessonSlots } from './lesson-schedule.ts';
import { renderLeaderboardHtml } from './leaderboard-view.ts';
import { getRoomControlSettings } from './multi-room-control.ts';
import { bindTeacherSettingsOnce, getTeacherControlState } from './teacher-settings.ts';
import type { RoomFeedItem, RoomState } from './types.ts';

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
  return renderFeedRowHtml({
    id: item.id,
    type: item.type,
    name: item.studentName,
    timestamp: item.timestamp,
    streak: item.streak,
    dismissible: true,
  });
}

export function updateTeacherStats(state: RoomState, selfUserId = '', canKick = false): void {
  const list = document.getElementById('teacherStatsList');
  const now = Date.now();
  const ctrl = getTeacherControlState();
  const saved = getRoomControlSettings(state.roomId);
  const effectiveResetAt = saved.reportResetAt ?? 0;
  const effectiveAllowance = saved.allowanceMin ?? DEFAULT_ALLOWANCE_MIN;
  const autoBreaks = computeAutoBreakIntervals(getSessionStartMs(state, now), now, ctrl.lessonSlots);
  const batchBreak: BreakInterval[] = saved.breakUntil && saved.breakUntil > effectiveResetAt
    ? [{ from: Math.max(effectiveResetAt, saved.breakUntil - 10 * 60_000), to: saved.breakUntil }]
    : [];
  const allBreaks = [...ctrl.breakIntervals, ...batchBreak, ...autoBreaks];
  const rows = sharedReport(state) ?? buildExitReportInBounds(state, effectiveResetAt, now, getAllowanceMs(effectiveAllowance), true, allBreaks, saved.exitRules);
  const reportMap = new Map(rows.map(r => [r.userId, r]));

  if (list) {
    const expanded = new Set<string>();
    const menus = new Set<string>();
    list.querySelectorAll<HTMLElement>('[data-student-id]').forEach(row => {
      const id = row.dataset.studentId ?? '';
      if (row.hasAttribute('open')) expanded.add(id);
      if (row.querySelector('.stat-more-menu[open]')) menus.add(id);
    });
    const students = filterAttendance(state, reportMap);
    list.innerHTML = students.length ? renderLeaderboardHtml(students, selfUserId, canKick, reportMap)
      : '<div class="exit-log-empty">Bu durumda katılımcı yok.</div>';
    list.querySelectorAll<HTMLElement>('[data-student-id]').forEach(row => {
      const id = row.dataset.studentId ?? '';
      if (expanded.has(id)) row.setAttribute('open', '');
      if (menus.has(id)) row.querySelector('.stat-more-menu')?.setAttribute('open', '');
    });
  }
  if (!ctrl.breakActive && ctrl.lessonSlots.length > 0) {
    const statusEl = document.getElementById('roomBreakStatus');
    if (statusEl) statusEl.textContent = isInsideLessonSlots(now, ctrl.lessonSlots) ? 'Ders saatinde' : 'Otomatik teneffüs';
  }
  if (canKick) {
    bindTeacherSettingsOnce(state.roomId ?? undefined, effectiveAllowance, () => updateTeacherStats(state, selfUserId, canKick));
  }
}
