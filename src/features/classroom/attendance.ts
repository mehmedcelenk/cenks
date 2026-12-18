import type { StudentExitSummary } from './exit-report.ts';
import type { RoomState, StudentStats } from './types.ts';

const labels = {
  all: 'Tümü', video: 'YouTube', spam: 'Hızlı seçim', unanswered: 'Cevapsız', left: 'Ayrıldı', offline: 'Sinyal yok', away: 'Arka planda', alert: 'Uyarı', active: 'Aktif',
};
type Group = keyof typeof labels;

export function attendanceGroups(state: RoomState, reports: ReadonlyMap<string, StudentExitSummary>) {
  const left = new Set<string>();
  for (const item of state.reportEvents?.length ? state.reportEvents : state.feedItems) {
    if (item.type === 'LEAVE') left.add(item.studentId);
    if (item.type === 'JOIN') left.delete(item.studentId);
  }
  const all = Object.values(state.studentStats).filter(s => !s.isHost);
  const groups: Record<Group, StudentStats[]> = { all, video: [], spam: [], unanswered: [], active: [], left: [], offline: [], away: [], alert: [] };
  for (const s of all) {
    if (!s.isOnline && left.has(s.id)) groups.left.push(s);
    else if (!s.isOnline) groups.offline.push(s);
    else if (!s.visible) groups.away.push(s);
    else groups.active.push(s);
    if (reports.get(s.id)?.video) groups.video.push(s);
    if (reports.get(s.id)?.spam) groups.spam.push(s);
    if (!s.correctCount && !s.incorrectCount) groups.unanswered.push(s);
    const severity = reports.get(s.id)?.severity;
    if (severity && severity !== 'good') groups.alert.push(s);
  }
  return groups;
}

let roomId: string | null = null;
let selected: Group = 'all';

export function resetAttendance(next: string | null): void {
  if (roomId === next) return;
  roomId = next;
  selected = 'all';
  for (const id of ['attendanceFilters', 'teacherStatsList', 'teacherExitLogsList']) {
    document.getElementById(id)?.replaceChildren();
  }
}

export function chooseAttendance(value: string | undefined): void {
  if (value && Object.hasOwn(labels, value)) selected = value as Group;
}

export function filterAttendance(state: RoomState, reports: ReadonlyMap<string, StudentExitSummary>): StudentStats[] {
  const groups = attendanceGroups(state, reports);
  const bar = document.getElementById('attendanceFilters');
  if (bar) {
    for (const key of Object.keys(labels) as Group[]) {
      let btn = bar.querySelector<HTMLButtonElement>('[data-group="' + key + '"]');
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.action = 'room-filter-attendance';
        btn.dataset.group = key;
        bar.append(btn);
      }
      btn.textContent = labels[key] + ' · ' + groups[key].length;
      btn.setAttribute('aria-pressed', String(selected === key));
    }
  }
  return groups[selected];
}
