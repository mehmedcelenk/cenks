import { escapeHtml } from '../../shared/escape.ts';
import type { RoomFeedItem, RoomState } from './types.ts';

export type ReportSeverity = 'good' | 'warn' | 'critical';

export interface StudentExitSummary {
  readonly userId: string;
  readonly name: string;
  readonly exitCount: number;
  readonly leaveCount: number;
  readonly totalAwayMs: number;
  readonly maxAwayMs: number;
  readonly currentlyAway: boolean;
  readonly severity: ReportSeverity;
  readonly flags: readonly string[];
}

const REPORT_WINDOW_MS = 60 * 60 * 1000;
const SEVERITY_RANK: Readonly<Record<ReportSeverity, number>> = { critical: 2, warn: 1, good: 0 };

function isExitEvent(type: RoomFeedItem['type']): boolean {
  return type === 'AWAY' || type === 'OFFLINE' || type === 'LEAVE';
}

function isReturnEvent(type: RoomFeedItem['type']): boolean {
  return type === 'RETURN' || type === 'ONLINE' || type === 'JOIN';
}

export function formatDurationTr(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec} sn`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${min} dk ${rem} sn` : `${min} dk`;
}

function evaluateSeverity(exitCount: number, leaveCount: number, totalAwayMs: number, maxAwayMs: number): ReportSeverity {
  if (leaveCount > 0 || exitCount >= 5 || totalAwayMs >= 120_000 || maxAwayMs >= 60_000) return 'critical';
  if (exitCount >= 2 || totalAwayMs >= 15_000) return 'warn';
  return 'good';
}

function buildFlags(exitCount: number, leaveCount: number, totalAwayMs: number, maxAwayMs: number, currentlyAway: boolean): string[] {
  const flags: string[] = [];
  if (exitCount >= 4) flags.push(`Sürekli çık-gir yaptı (${exitCount} kez)`);
  else if (exitCount > 0) flags.push(`${exitCount} kez dışarı çıktı`);
  if (totalAwayMs > 0) flags.push(`Toplam ${formatDurationTr(totalAwayMs)} boyunca yoktu`);
  if (maxAwayMs >= 15_000 && exitCount > 1) flags.push(`Tek seferde en uzun ${formatDurationTr(maxAwayMs)} yoktu`);
  if (leaveCount > 0) flags.push(`Sınıftan ayrıldı (${leaveCount} kez)`);
  if (currentlyAway) flags.push('Şu an dışarıda');
  if (flags.length === 0) flags.push('Tam odak, sorun yok');
  return flags;
}

/** Son 1 saatteki olaylardan her öğrencinin odak raporunu ve önem derecesini (yeşil/sarı/kırmızı) hesaplar. */
export function buildExitReport(state: RoomState, now = Date.now(), windowMs = REPORT_WINDOW_MS): StudentExitSummary[] {
  const cutoff = now - windowMs;
  const map = new Map<string, { name: string; exitCount: number; leaveCount: number; totalAwayMs: number; maxAwayMs: number; awaySince: number | null }>();

  for (const s of Object.values(state.studentStats)) {
    map.set(s.id, { name: s.name, exitCount: 0, leaveCount: 0, totalAwayMs: 0, maxAwayMs: 0, awaySince: null });
  }

  const ordered = [...state.feedItems].filter(item => item.timestamp >= cutoff).sort((a, b) => a.timestamp - b.timestamp);

  for (const item of ordered) {
    const rec = map.get(item.studentId) ?? { name: item.studentName, exitCount: 0, leaveCount: 0, totalAwayMs: 0, maxAwayMs: 0, awaySince: null };
    if (!map.has(item.studentId)) map.set(item.studentId, rec);
    if (item.type === 'LEAVE') rec.leaveCount++;
    if (isExitEvent(item.type)) {
      if (rec.awaySince === null) {
        rec.exitCount++;
        rec.awaySince = item.timestamp;
      }
    } else if (isReturnEvent(item.type) && rec.awaySince !== null) {
      const dur = Math.max(0, item.timestamp - rec.awaySince);
      rec.totalAwayMs += dur;
      if (dur > rec.maxAwayMs) rec.maxAwayMs = dur;
      rec.awaySince = null;
    }
  }

  const results: StudentExitSummary[] = [];
  for (const [userId, rec] of map.entries()) {
    let total = rec.totalAwayMs;
    let max = rec.maxAwayMs;
    const currentlyAway = rec.awaySince !== null;
    if (rec.awaySince !== null) {
      const openDur = Math.max(0, now - rec.awaySince);
      total += openDur;
      if (openDur > max) max = openDur;
    }
    const severity = evaluateSeverity(rec.exitCount, rec.leaveCount, total, max);
    const flags = buildFlags(rec.exitCount, rec.leaveCount, total, max, currentlyAway);
    results.push({ userId, name: rec.name, exitCount: rec.exitCount, leaveCount: rec.leaveCount, totalAwayMs: total, maxAwayMs: max, currentlyAway, severity, flags });
  }

  return results.sort((a, b) => {
    if (SEVERITY_RANK[b.severity] !== SEVERITY_RANK[a.severity]) return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (b.totalAwayMs !== a.totalAwayMs) return b.totalAwayMs - a.totalAwayMs;
    if (b.exitCount !== a.exitCount) return b.exitCount - a.exitCount;
    return a.name.localeCompare(b.name, 'tr');
  });
}

export function renderExitReportHtml(state: RoomState, now = Date.now()): string {
  const rows = buildExitReport(state, now);
  if (rows.length === 0) return '<div class="exit-log-empty">Son 1 saatte kayıtlı katılımcı yok.</div>';

  return rows.map(r => {
    const label = r.severity === 'critical' ? 'Çok sıkıntılı' : r.severity === 'warn' ? 'Problemli' : 'İyi';
    const items = r.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    return `<details class="report-student-row is-${r.severity}">
      <summary class="report-student-summary">
        <span class="report-dot is-${r.severity}" title="${label}" aria-label="${label}"></span>
        <span class="stat-name">${escapeHtml(r.name)}</span>
      </summary>
      <ul class="report-student-details">${items}</ul>
    </details>`;
  }).join('');
}
