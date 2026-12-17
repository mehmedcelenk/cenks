import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { callSupabaseRpc } from '../../data/supabase-rpc.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { KICK_SVG } from '../../shared/icons.ts';
import { buildExitReportInBounds, getAllowanceMs, type ExitRule, SEVERITY_RANK, type BreakInterval, type StudentExitSummary } from './exit-report.ts';
import { renderFeedRowHtml } from './feed-meta.ts';
import { renderStudentStatRowHtml } from './leaderboard-view.ts';
import type { FeedEventType, RoomState } from './types.ts';

export interface RoomControlSettings {
  readonly exitRules?: Record<string, ExitRule>;
  readonly allowanceMin?: number;
  readonly reportResetAt?: number;
  readonly breakUntil?: number | null;
}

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

export async function fetchOrgRoomsOverview(roomIds: readonly string[]): Promise<BatchOverviewData> {
  if (roomIds.length === 0) return { members: [], events: [] };
  const session = await ensureFreshSession();
  const res = await callSupabaseRpc(session, 'get_org_rooms_overview', { p_room_ids: roomIds });
  if (!res?.ok) return { members: [], events: [] };
  const data = await res.json().catch(() => null) as BatchOverviewData | null;
  return {
    members: Array.isArray(data?.members) ? data.members : [],
    events: Array.isArray(data?.events) ? data.events : [],
  };
}

export function renderBatchFeedHtml(events: readonly BatchEventItem[]): string {
  if (events.length === 0) return '<div class="exit-log-empty">Seçili sınıflarda henüz hareket yok.</div>';
  return `<div class="exit-log-list">${events.map(ev => renderFeedRowHtml({
    type: ev.kind,
    name: ev.name,
    timestamp: ev.ts,
    streak: ev.streak,
    roomName: ev.roomName,
  })).join('')}</div>`;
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
    const allowanceMs = getAllowanceMs(cfg.allowanceMin);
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
    for (const row of buildExitReportInBounds(fakeState, resetAt, now, allowanceMs, true, breaks, cfg.exitRules)) {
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
    const sa = SEVERITY_RANK[reports.get(`${a.roomId}:${a.userId}`)?.severity ?? 'good'];
    const sb = SEVERITY_RANK[reports.get(`${b.roomId}:${b.userId}`)?.severity ?? 'good'];
    if (sb !== sa) return sb - sa;
    if (b.correct !== a.correct) return b.correct - a.correct;
    return a.name.localeCompare(b.name, 'tr');
  });
  return `<div class="room-stats-list">${ranked.map((m, idx) => renderStudentStatRowHtml({
    index: idx,
    id: m.userId,
    name: m.name,
    isOnline: m.online,
    visible: m.visible,
    correctCount: m.correct,
    incorrectCount: m.wrong,
    canSeeFullName: true,
    roomTag: m.roomName,
    report: reports.get(`${m.roomId}:${m.userId}`),
    actionsHtml: `<button type="button" class="btn-kick-member" data-batch-kick-room="${escapeHtml(m.roomId)}" data-batch-kick-user="${escapeHtml(m.userId)}" onclick="event.stopPropagation()" aria-label="Çıkar" title="Sınıftan çıkar">${KICK_SVG}</button>`,
  })).join('')}</div>`;
}
