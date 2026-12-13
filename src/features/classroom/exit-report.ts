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

export interface ReportRenderOptions {
  readonly range?: string;
  readonly openIds?: ReadonlySet<string>;
  readonly allowanceMs?: number;
}

const HOUR_MS = 60 * 60 * 1000;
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

const DEFAULT_ALLOWANCE_MS = 3 * 60 * 1000;

function evaluateSeverity(
  totalAwayMs: number,
  allowanceMs: number,
  isPacketFinished: boolean,
): ReportSeverity {
  if (totalAwayMs <= allowanceMs) return 'good';
  if (isPacketFinished && totalAwayMs > allowanceMs * 2) return 'critical';
  return 'warn';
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

function getSessionStartMs(state: RoomState, now: number): number {
  let minTs = now;
  for (const item of state.feedItems) {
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
): StudentExitSummary[] {
  const map = new Map<string, { name: string; exitCount: number; leaveCount: number; totalAwayMs: number; maxAwayMs: number; awaySince: number | null }>();
  for (const s of Object.values(state.studentStats)) {
    map.set(s.id, { name: s.name, exitCount: 0, leaveCount: 0, totalAwayMs: 0, maxAwayMs: 0, awaySince: null });
  }
  const ordered = [...state.feedItems]
    .filter(item => item.timestamp >= startMs && item.timestamp <= endMs)
    .sort((a, b) => a.timestamp - b.timestamp);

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
      const openDur = Math.max(0, endMs - rec.awaySince);
      total += openDur;
      if (openDur > max) max = openDur;
    }
    const severity = evaluateSeverity(total, allowanceMs, isPacketFinished);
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

/** Son 1 saatteki (veya belirtilen penceredeki) olaylardan her öğrencinin odak raporunu hesaplar. */
export function buildExitReport(state: RoomState, now = Date.now(), windowMs = HOUR_MS): StudentExitSummary[] {
  return buildExitReportInBounds(state, now - windowMs, now);
}

export function renderExitReportHtml(state: RoomState, now = Date.now(), opts: ReportRenderOptions = {}): string {
  const range = opts.range || '1h';
  const openIds = opts.openIds ?? new Set<string>();
  const sessionStart = getSessionStartMs(state, now);
  const packetCount = Math.max(1, Math.ceil(Math.max(1, now - sessionStart) / HOUR_MS));

  const allowanceMs = opts.allowanceMs ?? DEFAULT_ALLOWANCE_MS;
  let startMs = now - HOUR_MS;
  let endMs = now;
  let isPacketFinished = false;
  if (range === '2h') { startMs = now - 2 * HOUR_MS; isPacketFinished = now - sessionStart >= HOUR_MS; }
  else if (range === 'all') { startMs = 0; isPacketFinished = now - sessionStart >= HOUR_MS; }
  else if (range.startsWith('p')) {
    const idx = Math.max(1, Number(range.slice(1)) || 1) - 1;
    startMs = sessionStart + idx * HOUR_MS;
    const packetEnd = startMs + HOUR_MS;
    endMs = Math.min(now, packetEnd);
    isPacketFinished = now >= packetEnd;
  } else {
    isPacketFinished = now - sessionStart >= HOUR_MS;
  }

  const pills: Array<{ id: string; label: string }> = [
    { id: '1h', label: 'Son 60 dk' },
    { id: 'all', label: 'Tümü' },
  ];
  if (packetCount > 1) {
    for (let i = 1; i <= Math.min(packetCount, 4); i++) {
      pills.push({ id: `p${i}`, label: `${i}. Paket` });
    }
  }

  const rows = buildExitReportInBounds(state, startMs, endMs, allowanceMs, isPacketFinished);
  const goodCount = rows.filter(r => r.severity === 'good').length;
  const warnCount = rows.filter(r => r.severity === 'warn').length;
  const critCount = rows.filter(r => r.severity === 'critical').length;

  const toolbar = `<div class="report-range-bar" role="tablist" aria-label="Rapor aralığı">
    ${pills.map(p => `<button type="button" class="btn-room-tool ${range === p.id ? 'is-active' : ''}" data-report-range="${p.id}">${p.label}</button>`).join('')}
    <span class="report-summary-counts" style="margin-left:auto;font-size:12px;color:var(--paper-text-muted);display:inline-flex;align-items:center;gap:6px;">
      <span>🟢 ${goodCount}</span><span>🟡 ${warnCount}</span><span>🔴 ${critCount}</span>
    </span>
  </div>`;

  if (rows.length === 0) return `${toolbar}<div class="exit-log-empty">Bu aralıkta kayıtlı katılımcı yok.</div>`;

  const body = rows.map(r => {
    const label = r.severity === 'critical' ? 'Çok sıkıntılı' : r.severity === 'warn' ? 'Problemli' : 'İyi';
    const items = r.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('');
    const openAttr = openIds.has(r.userId) ? ' open' : '';
    const durText = r.totalAwayMs > 0 ? formatDurationTr(r.totalAwayMs) : '—';
    return `<details class="report-student-row is-${r.severity}" data-report-user="${escapeHtml(r.userId)}"${openAttr}>
      <summary class="report-student-summary">
        <span class="report-dot is-${r.severity}" title="${label}" aria-label="${label}"></span>
        <span class="stat-name">${escapeHtml(r.name)}</span>
        <span style="margin-left:auto;font-size:11.5px;color:var(--paper-text-muted);">${escapeHtml(durText)}</span>
      </summary>
      <ul class="report-student-details">${items}</ul>
    </details>`;
  }).join('');

  return `${toolbar}${body}`;
}
