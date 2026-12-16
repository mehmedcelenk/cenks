import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { getSupabaseConfig } from '../../data/supabase-client.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { formatVisibleRoomName } from '../../shared/user-identity.ts';
import { allowanceMsFor, buildExitReportInBounds, type BreakInterval, type StudentExitSummary } from './exit-report.ts';
import type { FeedEventType, RoomState } from './types.ts';

export interface RoomControlSettings {
  readonly allowanceMin?: number;
  readonly reportResetAt?: number;
  readonly breaks?: readonly BreakInterval[];
  readonly breakUntil?: number | null;
}

const SEV_RANK = { critical: 2, warn: 1, good: 0 } as const;
const KICK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

export interface BatchMemberItem {
  readonly roomId: string;
  readonly roomName: string;
  readonly userId: string;
  readonly name: string;
  readonly online: boolean;
  readonly visible: boolean;
  readonly isHost: boolean;
  readonly correct: number;
  readonly wrong: number;
}

export interface BatchEventItem {
  readonly roomId: string;
  readonly roomName: string;
  readonly userId: string;
  readonly name: string;
  readonly kind: string;
  readonly streak?: number | null;
  readonly ts: number;
}

export interface BatchOverviewData {
  readonly members: readonly BatchMemberItem[];
  readonly events: readonly BatchEventItem[];
}

const KIND_META: Record<string, { text: string; icon: string; cls: string }> = {
  JOIN: { text: 'katıldı', icon: '🟢', cls: 'row-success' },
  LEAVE: { text: 'ayrıldı', icon: '🔴', cls: 'row-danger' },
  AWAY: { text: 'sekmeden çıktı', icon: '🔴', cls: 'row-danger' },
  RETURN: { text: 'geri döndü', icon: '🟢', cls: 'row-success' },
  OFFLINE: { text: 'çevrim dışı', icon: '🔴', cls: 'row-danger' },
  ONLINE: { text: 'çevrim içi', icon: '🟢', cls: 'row-success' },
  STREAK: { text: 'seri yaptı', icon: '🔥', cls: 'row-success' },
  IDLE: { text: 'hareketsiz', icon: '🟡', cls: 'row-warning' },
  ACTIVE: { text: 'aktif', icon: '🟢', cls: 'row-success' },
};

export async function fetchOrgRoomsOverview(roomIds: readonly string[]): Promise<BatchOverviewData> {
  const cfg = getSupabaseConfig();
  if (!cfg || roomIds.length === 0) return { members: [], events: [] };
  const session = await ensureFreshSession();
  if (!session?.accessToken) return { members: [], events: [] };
  const res = await fetch(`${cfg.url}/rest/v1/rpc/get_org_rooms_overview`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_room_ids: roomIds }),
  });
  if (!res.ok) return { members: [], events: [] };
  const data = await res.json().catch(() => null) as BatchOverviewData | null;
  return {
    members: Array.isArray(data?.members) ? data.members : [],
    events: Array.isArray(data?.events) ? data.events : [],
  };
}

export function renderBatchFeedHtml(events: readonly BatchEventItem[]): string {
  if (events.length === 0) return '<div class="exit-log-empty">Seçili sınıflarda henüz hareket yok.</div>';
  return `<div class="exit-log-list">${events.map(ev => {
    const meta = KIND_META[ev.kind] ?? { text: ev.kind, icon: '•', cls: '' };
    const status = ev.kind === 'STREAK' && ev.streak ? `${ev.streak}'li seri` : meta.text;
    const time = new Date(ev.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const name = formatVisibleRoomName(ev.name, true);
    return `<div class="exit-log-row ${meta.cls}">
      <span aria-hidden="true">${meta.icon}</span>
      <span class="batch-room-tag">${escapeHtml(ev.roomName)}</span>
      <span class="exit-log-name">${escapeHtml(name)}</span>
      <span class="exit-log-status">${escapeHtml(status)}</span>
      <time class="exit-log-time">${escapeHtml(time)}</time>
    </div>`;
  }).join('')}</div>`;
}

function buildBatchReports(
  members: readonly BatchMemberItem[],
  events: readonly BatchEventItem[],
  getSettings?: (roomId: string) => RoomControlSettings,
): Map<string, StudentExitSummary> {
  const now = Date.now();
  const byRoom = new Map<string, { members: BatchMemberItem[]; events: BatchEventItem[] }>();
  for (const m of members) {
    const bucket = byRoom.get(m.roomId) ?? { members: [], events: [] };
    bucket.members.push(m);
    byRoom.set(m.roomId, bucket);
  }
  for (const ev of events) {
    const bucket = byRoom.get(ev.roomId);
    if (bucket) bucket.events.push(ev);
  }
  const result = new Map<string, StudentExitSummary>();
  for (const [roomId, bucket] of byRoom) {
    const cfg = getSettings?.(roomId) ?? {};
    const resetAt = cfg.reportResetAt ?? 0;
    const allowanceMs = allowanceMsFor(cfg.allowanceMin);
    const breaks: BreakInterval[] = cfg.breakUntil && cfg.breakUntil > resetAt
      ? [{ from: Math.max(resetAt, cfg.breakUntil - 10 * 60_000), to: cfg.breakUntil }]
      : [];
    const studentStats: RoomState['studentStats'] = {};
    for (const m of bucket.members) {
      studentStats[m.userId] = {
        id: m.userId, name: m.name, stars: 0, joinedAt: 0, lastSeenAt: now,
        isOnline: m.online, visible: m.visible, isHost: m.isHost,
        answers: {}, correctCount: m.correct, incorrectCount: m.wrong,
      };
    }
    const reportEvents = bucket.events
      .filter(ev => ev.kind !== 'STREAK')
      .map((ev, i) => ({
        id: `${roomId}:${i}:${ev.ts}`,
        type: ev.kind as FeedEventType,
        studentId: ev.userId,
        studentName: ev.name,
        timestamp: ev.ts,
      }));
    const fakeState: RoomState = {
      roomId, roomName: bucket.members[0]?.roomName ?? '', userName: '', isHost: true,
      connection: 'connected', error: null, participantCount: bucket.members.length,
      focusQuestionId: null, studentStats, feedItems: reportEvents, reportEvents, announcement: null,
    };
    for (const row of buildExitReportInBounds(fakeState, resetAt, now, allowanceMs, true, [...(cfg.breaks ?? []), ...breaks])) {
      result.set(`${roomId}:${row.userId}`, row);
    }
  }
  return result;
}

export function renderBatchMembersHtml(
  members: readonly BatchMemberItem[],
  events: readonly BatchEventItem[] = [],
  getSettings?: (roomId: string) => RoomControlSettings,
): string {
  const students = members.filter(m => !m.isHost);
  if (students.length === 0) return '<div class="exit-log-empty">Seçili sınıflarda aktif katılımcı yok.</div>';
  const reports = buildBatchReports(students, events, getSettings);
  const ranked = [...students].sort((a, b) => {
    const sa = SEV_RANK[reports.get(`${a.roomId}:${a.userId}`)?.severity ?? 'good'];
    const sb = SEV_RANK[reports.get(`${b.roomId}:${b.userId}`)?.severity ?? 'good'];
    if (sb !== sa) return sb - sa;
    if (b.correct !== a.correct) return b.correct - a.correct;
    return a.name.localeCompare(b.name, 'tr');
  });
  return `<div class="room-stats-list">${ranked.map((m, idx) => {
    const dotCls = !m.online || !m.visible ? 'is-offline' : 'is-online';
    const dotLabel = !m.online ? 'Çevrim dışı' : m.visible ? 'Sınıfta' : 'Sekme arka planda';
    const name = formatVisibleRoomName(m.name, true);
    const rep = reports.get(`${m.roomId}:${m.userId}`);
    const sevClass = rep ? `is-sev-${rep.severity}` : '';
    const total = m.correct + m.wrong;
    const flagsHtml = rep
      ? `<ul class="report-student-details">${rep.flags.map(f => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
      : '';
    return `<details class="student-stat-row ${sevClass}">
      <summary class="student-stat-summary">
        <div class="student-stat-identity">
          <span class="stat-rank">#${idx + 1}</span>
          <span class="presence-dot ${dotCls}" title="${dotLabel}" aria-label="${dotLabel}"></span>
          <span class="batch-room-tag">${escapeHtml(m.roomName)}</span>
          <span class="stat-name">${escapeHtml(name)}</span>
        </div>
        <div class="stat-badges" title="Toplam / Doğru / Yanlış">
          <span class="stat-total">${total}</span><span class="stat-sep">/</span><span class="stat-correct">${m.correct}</span><span class="stat-sep">/</span><span class="stat-incorrect">${m.wrong}</span>
          <button type="button" class="btn-kick-member" data-batch-kick-room="${escapeHtml(m.roomId)}" data-batch-kick-user="${escapeHtml(m.userId)}" onclick="event.stopPropagation()" aria-label="Çıkar" title="Sınıftan çıkar">${KICK_SVG}</button>
        </div>
      </summary>
      ${flagsHtml}
    </details>`;
  }).join('')}</div>`;
}
