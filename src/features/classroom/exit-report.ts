import { escapeHtml } from '../../shared/escape.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import type { RoomFeedItem, RoomState } from './types.ts';

export type ReportSeverity = 'good' | 'warn' | 'critical';

export interface ExitRule {
  resetAt?: number;
  allowed?: number[];
}

export interface StudentExitSummary {
  readonly video?: boolean;
  readonly spam?: boolean;
  readonly lastExit?: number;
  readonly allowed?: boolean;
  readonly allowanceMs?: number;
  readonly userId: string;
  readonly name: string;
  readonly solvedCount: number;
  readonly exitCount: number;
  readonly leaveCount: number;
  readonly totalAwayMs: number;
  readonly maxAwayMs: number;
  readonly idleMs: number;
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

function effectiveAwayDuration(from: number, to: number, breaks: readonly BreakInterval[], now: number): number {
  let cursor = from;
  let duration = 0;
  for (const br of breaks) {
    if (br.from >= to) break;
    duration += Math.max(0, br.from - cursor);
    cursor = Math.max(cursor, br.to ?? now);
    if (cursor >= to) return duration;
  }
  return duration + to - cursor;
}

const HOUR_MS = 60 * 60 * 1000;
const MIN_AWAY_MS = 3_000;
const IDLE_REPORT_MS = 5 * 60 * 1000;
export const DEFAULT_ALLOWANCE_MIN = 5;
export function getAllowanceMs(minutes = DEFAULT_ALLOWANCE_MIN): number {
  return minutes === 0 ? Infinity : minutes * 60_000;
}

export const DEFAULT_ALLOWANCE_MS = DEFAULT_ALLOWANCE_MIN * 60 * 1000;
export const SEVERITY_RANK: Readonly<Record<ReportSeverity, number>> = { critical: 2, warn: 1, good: 0 };

function isExitEvent(type: RoomFeedItem['type']): boolean {
  return type === 'AWAY' || type === 'OFFLINE' || type === 'LEAVE';
}

function isReturnEvent(type: RoomFeedItem['type']): boolean {
  return type === 'RETURN' || type === 'ONLINE' || type === 'JOIN';
}

export function formatManagerStudentName(rawName: string): string {
  const full = extractEditableFullName(rawName);
  return full || rawName.replace(/^@+/, '');
}

export function formatDurationTr(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec} sn`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${min} dk ${rem} sn` : `${min} dk`;
}

function evaluateSeverity(
  totalAwayMs: number,
  idleMs: number,
  allowanceMs: number,
  isPacketFinished: boolean,
): ReportSeverity {
  if (isPacketFinished && (totalAwayMs > allowanceMs || idleMs >= IDLE_REPORT_MS * 3)) return 'critical';
  if (totalAwayMs > allowanceMs * 0.75 || idleMs >= IDLE_REPORT_MS) return 'warn';
  return 'good';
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
  rules: Record<string, ExitRule> = {},
  serverLive = false,
): StudentExitSummary[] {
  const sortedBreaks = [...breaks].sort((a, b) => a.from - b.from);
  interface IntervalRec {
    name: string;
    idleMs: number;
    intervals: Array<{ from: number; to: number | null; offline: boolean; isLeave: boolean }>;
  }
  const map = new Map<string, IntervalRec>();
  for (const s of Object.values(state.studentStats)) {
    map.set(s.id, { name: formatManagerStudentName(s.name), idleMs: s.idleMs ?? 0, intervals: [] });
  }

  const ordered = [...getReportEvents(state)].sort((a, b) => a.timestamp - b.timestamp);
  for (const item of ordered) {
    let rec = map.get(item.studentId);
    if (!rec) {
      rec = { name: formatManagerStudentName(item.studentName), idleMs: 0, intervals: [] };
      map.set(item.studentId, rec);
    }
    const last = rec.intervals[rec.intervals.length - 1];
    if (isExitEvent(item.type)) {
      if (last?.to === null && item.type === 'OFFLINE' && !last.offline) continue;
      if (last?.to === null && (last.offline && item.type !== 'OFFLINE' || item.type === 'LEAVE' && !last.isLeave)) {
        last.to = item.timestamp;
      }
      if (!last || last.to !== null) {
        rec.intervals.push({ from: item.timestamp, to: null, offline: item.type === 'OFFLINE', isLeave: item.type === 'LEAVE' });
      }
    } else if (isReturnEvent(item.type) && last && last.to === null) {
      if (last.isLeave && item.type !== 'JOIN') continue;
      if (item.type === 'ONLINE' && !last.offline) continue;
      last.to = item.timestamp;
    }
  }

  const results: StudentExitSummary[] = [];
  for (const [userId, rec] of map.entries()) {
    const flags: string[] = [];
    const rule = rules[userId];
    const resetAt = Math.max(startMs, rule?.resetAt ?? 0);
    let lastExit: number | undefined;
    let allowed = false;
    let exitCount = 0;
    let leaveCount = 0;
    let total = 0;
    let max = 0;
    let currentlyAway = false;

    for (const iv of rec.intervals) {
      const rawEnd = iv.to ?? endMs;
      const rawDur = Math.max(0, rawEnd - iv.from);
      if (iv.to !== null && rawDur < MIN_AWAY_MS && !iv.isLeave) continue;
      const clipStart = Math.max(iv.from, resetAt);
      const clipEnd = Math.min(rawEnd, endMs);
      if (clipEnd <= clipStart) continue;
      const dur = effectiveAwayDuration(clipStart, clipEnd, sortedBreaks, endMs);
      if (dur === 0 && breaks.length > 0) continue;
      if (iv.offline) {
        flags.push(`${formatDurationTr(dur)} bağlantı yok`);
        continue;
      }
      lastExit = iv.from;
      allowed = rule?.allowed?.includes(iv.from) ?? false;
      if (allowed) {
        flags.push(`${formatDurationTr(dur)} izinli`);
        continue;
      }
      const label = iv.isLeave ? 'sınıftan ayrı' : iv.to === null ? 'dışarıda' : 'çıktı';
      flags.push(`${formatDurationTr(dur)} ${label}`);
      exitCount++;
      if (iv.isLeave && iv.from >= startMs && iv.from <= endMs) leaveCount++;
      total += dur;
      if (dur > max) max = dur;
      if (iv.to === null && endMs >= iv.from) currentlyAway = true;
    }

    const studentNow = state.studentStats[userId];
    const solvedCount = studentNow ? Math.max(Object.keys(studentNow.answers).length, studentNow.correctCount + studentNow.incorrectCount) : 0;
    const live = serverLive || endMs >= Date.now() - 5_000;
    const joined = studentNow?.joinedAt ?? 0;
    const sinceJoin = Math.max(startMs, joined);
    const noAnswerMs = live && studentNow?.isOnline && joined > 0 && !solvedCount
      ? effectiveAwayDuration(sinceJoin, endMs, sortedBreaks, endMs) : 0;
    const idleMs = live ? Math.max(rec.idleMs, noAnswerMs >= IDLE_REPORT_MS * 2 ? noAnswerMs : 0) : 0;
    const severity = evaluateSeverity(total, idleMs, allowanceMs, isPacketFinished);
    if (live && rec.idleMs >= IDLE_REPORT_MS) flags.push(`${formatDurationTr(rec.idleMs)} etkileşim yok`);
    if (noAnswerMs >= IDLE_REPORT_MS * 2) flags.push(`${formatDurationTr(noAnswerMs)} cevap kaydı yok`);
    if (!flags.length) flags.push('Uyarı yok');
    results.push({ lastExit, allowed, allowanceMs, userId, name: rec.name, solvedCount, exitCount, leaveCount, totalAwayMs: total, maxAwayMs: max, idleMs, currentlyAway, severity, flags });
  }

  return results.sort((a, b) => {
    if (SEVERITY_RANK[b.severity] !== SEVERITY_RANK[a.severity]) return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (b.totalAwayMs !== a.totalAwayMs) return b.totalAwayMs - a.totalAwayMs;
    if (b.idleMs !== a.idleMs) return b.idleMs - a.idleMs;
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
    const label = r.severity === 'critical' ? 'Çok sıkıntılı' : r.severity === 'warn' ? 'Problemli' : 'İyi';
    const items = r.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const openAttr = openIds.has(r.userId) ? ' open' : '';
    const durText = r.totalAwayMs > 0 ? formatDurationTr(r.totalAwayMs) : (r.idleMs >= IDLE_REPORT_MS ? 'Hareketsiz' : '—');
    return `<details class="report-student-row is-${r.severity}" data-report-user="${escapeHtml(r.userId)}" style="display:block;width:100%;"${openAttr}>
      <summary class="report-student-summary" style="display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;">
        <span class="report-dot is-${r.severity}" title="${label}" aria-label="${label}"></span>
        <span class="stat-name" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(r.name)}</span>
        <span style="flex-shrink:0;font-size:11.5px;color:var(--paper-text-muted);">${r.solvedCount} soru · ${escapeHtml(durText)}</span>
      </summary>
      <ul class="report-student-details" style="display:block;width:100%;margin:6px 0 0;padding:8px 12px 8px 24px;box-sizing:border-box;border-top:1px solid rgba(148,163,184,0.16);">${items}</ul>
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
