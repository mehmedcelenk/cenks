import { escapeHtml } from '../../shared/escape.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import type { RoomFeedItem, RoomState } from './types.ts';

export type ReportSeverity = 'good' | 'warn' | 'critical';

export interface StudentExitSummary {
  readonly userId: string;
  readonly name: string;
  readonly solvedCount: number;
  readonly exitCount: number;
  readonly leaveCount: number;
  readonly totalAwayMs: number;
  readonly maxAwayMs: number;
  readonly currentlyAway: boolean;
  readonly severity: ReportSeverity;
  readonly flags: readonly string[];
}

export interface BreakInterval {
  readonly from: number;
  readonly to: number | null;
}

export interface ReportRenderOptions {
  readonly range?: string;
  readonly openIds?: ReadonlySet<string>;
  readonly allowanceMs?: number;
  readonly breaks?: readonly BreakInterval[];
}

// Teneffüsleri önce birleştir. Çakışan ders dışı süreleri yalnız bir kez düş.
function mergeBreaks(breaks: readonly BreakInterval[], now: number) {
  const merged: { from: number; to: number }[] = [];
  for (const { from, to } of [...breaks].sort((a, b) => a.from - b.from)) {
    const end = to ?? now;
    if (end <= from) continue;
    const last = merged.at(-1);
    if (last && last.to >= from) last.to = Math.max(last.to, end);
    else merged.push({ from, to: end });
  }
  return merged;
}

export function allowanceMsFor(minutes = 5): number {
  return minutes === 0 ? Infinity : minutes * 60_000;
}

const HOUR_MS = 60 * 60 * 1000;
const MIN_AWAY_MS = 3_000;
const DEFAULT_ALLOWANCE_MS = allowanceMsFor();
const SEVERITY_RANK: Readonly<Record<ReportSeverity, number>> = { critical: 2, warn: 1, good: 0 };

export function formatManagerStudentName(rawName: string): string {
  const full = extractEditableFullName(rawName);
  return full || rawName.replace(/^@+/, '');
}

export function formatDurationTr(ms: number): string {
  if (ms === Infinity) return '∞';
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec} sn`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${min} dk ${rem} sn` : `${min} dk`;
}

function buildFlags(exitCount: number, leaveCount: number, totalAwayMs: number, maxAwayMs: number, solved: number, currentlyAway: boolean, allowance: number): string[] {
  const flags = [`Toplam dışarıda: ${formatDurationTr(Math.ceil(totalAwayMs / 1000) * 1000)} · Hak: ${formatDurationTr(allowance)}`];
  if (!solved) flags.push('Hiç soru çözmedi.');
  if (exitCount) flags.push(`${exitCount} kez dışarı çıktı`);
  if (maxAwayMs >= 15_000 && exitCount > 1) flags.push(`Tek seferde en uzun ${formatDurationTr(maxAwayMs)} yoktu`);
  if (leaveCount > 0) flags.push(`Sınıftan ayrıldı (${leaveCount} kez)`);
  if (currentlyAway) flags.push('Şu an dışarıda');
  return flags;
}

function getReportEvents(state: RoomState): readonly RoomFeedItem[] {
  return state.reportEvents && state.reportEvents.length > 0 ? state.reportEvents : state.feedItems;
}

export function getSessionStartMs(state: RoomState, now: number): number {
  let minTs = now;
  for (const s of Object.values(state.studentStats)) {
    if (s.joinedAt > 0 && s.joinedAt < minTs) minTs = s.joinedAt;
  }
  for (const item of getReportEvents(state)) {
    if (item.timestamp > 0 && item.timestamp < minTs) minTs = item.timestamp;
  }
  return minTs;
}

export function buildExitReportInBounds(
  state: RoomState,
  startMs: number,
  endMs: number,
  allowanceMs = DEFAULT_ALLOWANCE_MS,
  isPacketFinished = true,
  breaks: readonly BreakInterval[] = [],
): StudentExitSummary[] {
  interface IntervalRec {
    name: string;
    hidden: boolean;
    intervals: Array<{ from: number; to: number | null; isLeave: boolean }>;
  }
  const map = new Map<string, IntervalRec>();
  for (const s of Object.values(state.studentStats)) {
    map.set(s.id, { name: formatManagerStudentName(s.name), hidden: false, intervals: [] });
  }

  const ordered = [...getReportEvents(state)].sort((a, b) => a.timestamp - b.timestamp);
  for (const item of ordered) {
    let rec = map.get(item.studentId);
    if (!rec) {
      rec = { name: formatManagerStudentName(item.studentName), hidden: false, intervals: [] };
      map.set(item.studentId, rec);
    }
    const last = rec.intervals[rec.intervals.length - 1];
    // Bağlantı geri gelse bile sekme hâlâ arka planda olabilir.
    if (item.type === 'AWAY') rec.hidden = true;
    if (item.type === 'RETURN') rec.hidden = false;
    if (item.type === 'AWAY' || item.type === 'OFFLINE' || item.type === 'LEAVE') {
      if (!last || last.to !== null) {
        rec.intervals.push({ from: item.timestamp, to: null, isLeave: item.type === 'LEAVE' });
      } else if (item.type === 'LEAVE') {
        last.isLeave = true;
      }
    } else if (!rec.hidden && last?.to === null &&
      (item.type === 'JOIN' || item.type === 'RETURN' || item.type === 'ONLINE')) {
      last.to = item.timestamp;
    }
  }

  const pauses = mergeBreaks(breaks, endMs);
  const results: StudentExitSummary[] = [];
  for (const [userId, rec] of map.entries()) {
    let exitCount = 0;
    let leaveCount = 0;
    let total = 0;
    let max = 0;
    let currentlyAway = false;

    for (const iv of rec.intervals) {
      const rawEnd = iv.to ?? endMs;
      const rawDur = Math.max(0, rawEnd - iv.from);
      if (iv.to !== null && rawDur < MIN_AWAY_MS && !iv.isLeave) continue;
      const clipStart = Math.max(iv.from, startMs);
      const clipEnd = Math.min(rawEnd, endMs);
      if (clipEnd <= clipStart) continue;
      let dur = clipEnd - clipStart;
      for (const pause of pauses) {
        if (pause.from >= clipEnd) break;
        dur -= Math.max(0, Math.min(clipEnd, pause.to) - Math.max(clipStart, pause.from));
      }
      if (dur <= 0) continue;
      exitCount++;
      if (iv.isLeave && iv.from >= startMs && iv.from <= endMs) leaveCount++;
      total += dur;
      if (dur > max) max = dur;
      if (iv.to === null && endMs >= iv.from) currentlyAway = true;
    }

    const studentNow = state.studentStats[userId];
    const solvedCount = studentNow ? Math.max(Object.keys(studentNow.answers).length, studentNow.correctCount + studentNow.incorrectCount) : 0;
    const severity = isPacketFinished && total > allowanceMs ? 'critical'
      : total > allowanceMs * 0.75 ? 'warn' : 'good';
    const flags = buildFlags(exitCount, leaveCount, total, max, solvedCount, currentlyAway, allowanceMs);
    results.push({ userId, name: rec.name, solvedCount, exitCount, leaveCount, totalAwayMs: total, maxAwayMs: max, currentlyAway, severity, flags });
  }

  return results.sort((a, b) => {
    if (SEVERITY_RANK[b.severity] !== SEVERITY_RANK[a.severity]) return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (b.totalAwayMs !== a.totalAwayMs) return b.totalAwayMs - a.totalAwayMs;
    if (b.exitCount !== a.exitCount) return b.exitCount - a.exitCount;
    return a.name.localeCompare(b.name, 'tr');
  });
}

export function buildExitReport(state: RoomState, now = Date.now(), windowMs = HOUR_MS): StudentExitSummary[] {
  return buildExitReportInBounds(state, now - windowMs, now);
}

export function renderExitReportHtml(state: RoomState, now = Date.now(), opts: ReportRenderOptions = {}): string {
  const openIds = opts.openIds ?? new Set<string>();
  const allowanceMs = opts.allowanceMs ?? DEFAULT_ALLOWANCE_MS;

  const rows = buildExitReportInBounds(state, 0, now, allowanceMs, true, opts.breaks ?? []);
  const goodCount = rows.filter(r => r.severity === 'good').length;
  const warnCount = rows.filter(r => r.severity === 'warn').length;
  const critCount = rows.filter(r => r.severity === 'critical').length;

  const toolbar = `<div class="report-range-bar" aria-label="Oturum özeti">
    <span class="report-session-label" style="font-size:12px;font-weight:700;color:var(--paper-text);">Oturum Özeti · Hak: ${formatDurationTr(allowanceMs)}</span>
    <span class="report-summary-counts" style="margin-left:auto;font-size:12px;color:var(--paper-text-muted);display:inline-flex;align-items:center;gap:6px;">
      <span>🟢 ${goodCount}</span><span>🟡 ${warnCount}</span><span>🔴 ${critCount}</span>
    </span>
  </div>`;

  if (rows.length === 0) return `${toolbar}<div class="exit-log-empty">Bu oturumda kayıtlı katılımcı yok.</div>`;

  const renderRow = (r: StudentExitSummary): string => {
    const label = r.severity === 'critical' ? 'Hak aşıldı' : r.severity === 'warn' ? 'Hakka yaklaştı' : 'İyi';
    const items = r.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const openAttr = openIds.has(r.userId) ? ' open' : '';
    const durText = r.totalAwayMs > 0 ? formatDurationTr(r.totalAwayMs) : '—';
    return `<details class="report-student-row is-${r.severity}" data-report-user="${escapeHtml(r.userId)}"${openAttr}>
      <summary class="report-student-summary">
        <span class="report-dot is-${r.severity}" title="${label}" aria-label="${label}"></span>
        <span class="stat-name">${escapeHtml(r.name)}</span>
        <span style="margin-left:auto;font-size:11.5px;color:var(--paper-text-muted);">${r.solvedCount} soru · ${escapeHtml(durText)}</span>
      </summary>
      <ul class="report-student-details">${items}</ul>
    </details>`;
  };

  const flagged = rows.filter(r => r.severity !== 'good');
  const good = rows.filter(r => r.severity === 'good');
  const body = flagged.length > 0 && good.length > 0
    ? flagged.map(renderRow).join('')
      + `<details class="report-good-group" style="margin-top:6px;"><summary style="cursor:pointer;font-size:12px;color:var(--paper-text-muted);padding:6px 4px;">🟢 Sorunsuz talebeler (${good.length})</summary>${good.map(renderRow).join('')}</details>`
    : rows.map(renderRow).join('');

  return `${toolbar}${body}`;
}
