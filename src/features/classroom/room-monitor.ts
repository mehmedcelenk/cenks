import { ensureFreshSession, getActiveSession } from '../../app/auth-bridge.ts';
import { callSupabaseRpc } from '../../data/supabase-rpc.ts';
import { buildExitReportInBounds, getAllowanceMs, getSessionStartMs } from './exit-report.ts';
import { computeAutoBreakIntervals } from './lesson-schedule.ts';
import type { LessonSlot } from './lesson-schedule.ts';
import type { BreakInterval, ExitRule } from './exit-report.ts';
export interface RoomControlSettings {
  readonly breakIntervals?: BreakInterval[];
  readonly lessonSlots?: LessonSlot[];
  readonly exitRules?: Record<string, ExitRule>;
  readonly allowanceMin?: number;
  readonly reportResetAt?: number;
  readonly breakUntil?: number | null;
}


import { showRoomToast } from './toast.ts';
import type { RoomFeedItem, RoomState } from './types.ts';

interface Monitor {
  now: number;
  members: Record<string, { idle: number; joined: number; spam: boolean; video: boolean }> | null;
  events: RoomFeedItem[];
  settings: RoomControlSettings;
}
const monitors = new Map<string, Monitor>();
let owner = '';
let pending = Promise.resolve();

export function getMonitor(roomId: string) {
  if (!owner || owner !== getActiveSession()?.user.id) return;
  return monitors.get(roomId);
}

export async function refreshMonitor(ids: readonly string[]) {
  const session = await ensureFreshSession();
  if (!session) return;
  const response = await callSupabaseRpc(session, 'read_room_monitor', { p_room_ids: ids }, { timeoutMs: 8000 });
  if (!response?.ok) throw new Error('Ortak sınıf raporu alınamadı.');
  const data: Record<string, Monitor> = await response.json();
  if (getActiveSession()?.user.id !== session.user.id) return;
  if (owner !== session.user.id) monitors.clear();
  owner = session.user.id;
  for (const id of ids) {
    const next = data?.[id];
    if (!next) monitors.delete(id);
    else if (next.now >= (monitors.get(id)?.now ?? 0)) monitors.set(id, next);
  }
}

export function saveMonitor(id: string, patch: RoomControlSettings) {
  const uid = getActiveSession()?.user.id;
  if (!uid) return;
  const current = getMonitor(id);
  if (current) current.settings = { ...current.settings, ...patch };
  pending = pending.then(async () => {
    const session = await ensureFreshSession();
    if (uid !== session?.user.id) return;
    const res = await callSupabaseRpc(session, 'update_room_monitor', { p_room_id: id, p_patch: patch }, { timeoutMs: 8000 });
    if (!res?.ok) throw new Error('Ayar kaydedilemedi.');
    await refreshMonitor([id]);
  }).catch(() => showRoomToast('Eşitleme hatası', 'Oda ayarını kontrol edin.'));
}

export function sharedReport(state: RoomState, snapshot = getMonitor(state.roomId ?? '')) {
  if (!snapshot) return;
  const { members, settings, events, now } = snapshot;
  const studentStats = { ...state.studentStats };
  for (const [id, s] of Object.entries(studentStats)) {
    const member = members?.[id];
    if (member) studentStats[id] = { ...s, idleMs: member.idle, joinedAt: member.joined };
  }
  const room = { ...state, studentStats, reportEvents: events, feedItems: events };
  const reset = settings.reportResetAt ?? 0;
  const breaks = [...(settings.breakIntervals ?? []),
    ...computeAutoBreakIntervals(getSessionStartMs(room, now), now, settings.lessonSlots ?? [])];
  if (settings.breakUntil && settings.breakUntil > reset) {
    breaks.push({ from: Math.max(reset, settings.breakUntil - 600000), to: settings.breakUntil });
  }
  return buildExitReportInBounds(room, reset, now, getAllowanceMs(settings.allowanceMin), true, breaks, settings.exitRules, true)
    .map(row => {
      const member = members?.[row.userId];
      const video = Boolean(member?.video);
      if (!member?.spam) return { ...row, video };
      return { ...row, video, spam: true, severity: 'critical' as const,
        flags: ['Hızlı seçim engellendi · son 3 dk', ...row.flags] };
    });
}
