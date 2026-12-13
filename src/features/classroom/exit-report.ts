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
  let dur = Math.max(0, to - from);
  if (dur <= 0 || breaks.length === 0) return dur;
  for (const br of breaks) {
    const bStart = Math.max(from, br.from);
    const bEnd = Math.min(to, br.to ?? now);
    if (bEnd > bStart) dur -= (bEnd - bStart);
  }
  return Math.max(0, dur);
}

const HOUR_MS = 60 * 60 * 1000;
const MIN_AWAY_MS = 3_000;
const IDLE_REPORT_MS = 5 * 60 * 1000;
const DEFAULT_ALLOWANCE_MS = 3 * 60 * 1000;
const SEVERITY_RANK: Readonly<Record<ReportSeverity, number>> = { critical: 2, warn: 1, good: 0 };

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
  if (isPacketFinished && (totalAwayMs > allowanceMs * 2 || idleMs >= IDLE_REPORT_MS * 3)) return 'critical';
  if (totalAwayMs > allowanceMs || idleMs >= IDLE_REPORT_MS) return 'warn';
  return 'good';
}

function buildFlags(exitCount: number, leaveCount: number, totalAwayMs: number, maxAwayMs: number, idleMs: number, currentlyAway: boolean): string[] {
  const flags: string[] = [];
  if (idleMs >= IDLE_REPORT_MS) flags.push(`Hiçbir şey yapmadı (${formatDurationTr(idleMs)} hareketsiz)`);
  if (exitCount >= 4) flags.push(`Sürekli çık-gir yaptı (${exitCount} kez)`);
  else if (exitCount > 0) flags.push(`${exitCount} kez dışarı çıktı`);
  if (totalAwayMs > 0) flags.push(`Toplam ${formatDurationTr(totalAwayMs)} boyunca yoktu`);
  if (maxAwayMs >= 15_000 && exitCount > 1) flags.push(`Tek seferde en uzun ${formatDurationTr(maxAwayMs)} yoktu`);
  if (leaveCount > 0) flags.push(`Sınıftan ayrıldı (${leaveCount} kez)`);
  if (currentlyAway) flags.push('Şu an dışarıda');
  if (flags.length === 0) flags.push('Tam odak, sorun yok');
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
    idleMs: number;
    intervals: Array<{ from: number; to: number | null; isLeave: boolean }>;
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
      if (!last || last.to !== null) {
        rec.intervals.push({ from: item.timestamp, to: null, isLeave: item.type === 'LEAVE' });
      } else if (item.type === 'LEAVE') {
        last.isLeave = true;
      }
    } else if (isReturnEvent(item.type) && last && last.to === null) {
      last.to = item.timestamp;
    }
  }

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
      const dur = effectiveAwayDuration(clipStart, clipEnd, breaks, endMs);
      if (dur === 0 && breaks.length > 0) continue;
      exitCount++;
      if (iv.isLeave && iv.from >= startMs && iv.from <= endMs) leaveCount++;
      total += dur;
      if (dur > max) max = dur;
      if (iv.to === null && endMs >= iv.from) currentlyAway = true;
    }

    const studentNow = state.studentStats[userId];
    const solvedCount = studentNow ? Math.max(Object.keys(studentNow.answers).length, studentNow.correctCount + studentNow.incorrectCount) : 0;
    const idleMs = endMs >= Date.now() - 5_000
      ? Math.max(rec.idleMs, (!studentNow || solvedCount > 0 || studentNow.joinedAt <= 0) ? 0 : (endMs - Math.max(startMs, studentNow.joinedAt) >= IDLE_REPORT_MS * 2 ? endMs - Math.max(startMs, studentNow.joinedAt) : 0))
      : 0;

    const severity = evaluateSeverity(total, idleMs, allowanceMs, isPacketFinished);
    const flags = buildFlags(exitCount, leaveCount, total, max, idleMs, currentlyAway);
    results.push({ userId, name: rec.name, solvedCount, exitCount, leaveCount, totalAwayMs: total, maxAwayMs: max, idleMs, currentlyAway, severity, flags });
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
  const sessionStart = getSessionStartMs(state, now);
  const packetCount = Math.max(1, Math.ceil(Math.max(1, now - sessionStart) / HOUR_MS));
  const defaultRange = `p${packetCount}`;
  const range = (!opts.range || opts.range === '1h') ? defaultRange : opts.range;
  const openIds = opts.openIds ?? new Set<string>();
  const allowanceMs = opts.allowanceMs ?? DEFAULT_ALLOWANCE_MS;

  let startMs = 0;
  let endMs = now;
  let isPacketFinished = now - sessionStart >= HOUR_MS;
  if (range.startsWith('p')) {
    const idx = Math.max(1, Number(range.slice(1)) || 1) - 1;
    startMs = sessionStart + idx * HOUR_MS;
    const packetEnd = startMs + HOUR_MS;
    endMs = Math.min(now, packetEnd);
    isPacketFinished = now >= packetEnd;
  }

  const pills: Array<{ id: string; label: string }> = [];
  const startPacket = packetCount > 6 ? packetCount - 4 : 1;
  if (startPacket > 1) pills.push({ id: 'p1', label: '1. Paket' });
  for (let i = startPacket; i <= packetCount; i++) {
    pills.push({ id: `p${i}`, label: `${i}. Paket` });
  }
  pills.push({ id: 'all', label: 'Tümü' });

  const effectiveAllowanceMs = range === 'all' ? allowanceMs * Math.max(1, packetCount) : allowanceMs;
  const rows = buildExitReportInBounds(state, startMs, endMs, effectiveAllowanceMs, isPacketFinished, opts.breaks ?? []);
  const goodCount = rows.filter(r => r.severity === 'good').length;
  const warnCount = rows.filter(r => r.severity === 'warn').length;
  const critCount = rows.filter(r => r.severity === 'critical').length;

  const toolbar = `<div class="report-range-bar" role="tablist" aria-label="Rapor aralığı">
    ${pills.map(p => `<button type="button" class="btn-room-tool ${range === p.id ? 'is-active' : ''}" data-report-range="${p.id}">${p.label}</button>`).join('')}
    <span class="report-summary-counts" style="margin-left:auto;font-size:12px;color:var(--paper-text-muted);display:inline-flex;align-items:center;gap:6px;">
      <span>🟢 ${goodCount}</span><span>🟡 ${warnCount}</span><span>🔴 ${critCount}</span>
    </span>
  </div>`;

  if (rows.length === 0) return `${toolbar}<div class="exit-log-empty">Bu pakette kayıtlı katılımcı yok.</div>`;

  const renderRow = (r: StudentExitSummary): string => {
    const label = r.severity === 'critical' ? 'Çok sıkıntılı' : r.severity === 'warn' ? 'Problemli' : 'İyi';
    const items = r.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const openAttr = openIds.has(r.userId) ? ' open' : '';
    const durText = r.totalAwayMs > 0 ? formatDurationTr(r.totalAwayMs) : (r.idleMs >= IDLE_REPORT_MS ? 'Hareketsiz' : '—');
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
      + `<details class="report-good-group" style="margin-top:6px;"><summary style="cursor:pointer;font-size:12px;color:var(--paper-text-muted);padding:6px 4px;">🟢 Sorunsuz öğrenciler (${good.length})</summary>${good.map(renderRow).join('')}</details>`
    : rows.map(renderRow).join('');

  return `${toolbar}${body}`;
}
