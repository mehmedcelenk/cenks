import type { RoomSnapshot } from '../../data/classroom.ts';
import type { RoomState } from './types.ts';
import type { PendingAnswers } from './session-store.ts';
import { showRoomToast } from './toast.ts';
import { state as appState } from '../../app/state.ts';
import { canUseInstitutionalFeature } from '../../shared/entitlements.ts';

export function emptyRoomState(): RoomState {
  return { roomId: null, roomName: '', userName: '', isHost: false, connection: 'idle',
    error: null, participantCount: 0, focusQuestionId: null, studentStats: {}, feedItems: [], reportEvents: [], announcement: null };
}

export function snapshotToState(snapshot: RoomSnapshot, userId: string, previous?: RoomState): RoomState {
  const state = emptyRoomState();
  state.roomId = snapshot.roomId;
  state.roomName = snapshot.roomName;
  const selfMember = snapshot.members.find(member => member.userId === userId);
  state.isHost = snapshot.hostId === userId || Boolean(selfMember?.isHost)
    || canUseInstitutionalFeature(appState.organization, 'classroom_manage');
  state.connection = 'connected';
  state.participantCount = snapshot.participantCount;
  state.focusQuestionId = typeof snapshot.focusQuestionId === 'number' ? snapshot.focusQuestionId : null;
  state.announcement = snapshot.announcement;
  for (const member of snapshot.members) {
    if (member.userId === userId) state.userName = member.name;
    if (member.userId === snapshot.hostId || member.isHost) continue;
    const answers = member.answers;
    const prevStudent = previous?.studentStats[member.userId];
    state.studentStats[member.userId] = { id: member.userId, name: member.name,
      avatarId: typeof (member as { avatarId?: unknown }).avatarId === 'string' ? (member as { avatarId?: string }).avatarId : null,
      stars: typeof member.stars === 'number' && Number.isFinite(member.stars) ? member.stars : 0,
      joinedAt: member.joinedAt, lastSeenAt: member.lastSeenAt, isOnline: member.online,
      isHost: Boolean(member.isHost),
      visible: member.visible,
      idleMs: Object.keys(answers).length > Object.keys(prevStudent?.answers ?? {}).length ? 0 : prevStudent?.idleMs,
      answers, choices: member.choices,
      correctCount: Object.values(answers).filter(Boolean).length,
      incorrectCount: Object.values(answers).filter(v => !v).length };
  }
  const hostIds = new Set<string>([snapshot.hostId, ...snapshot.members.filter(m => m.isHost).map(m => m.userId)]);
  state.feedItems = snapshot.events.map(event => ({ id: event.id, type: event.type,
    studentId: event.userId, studentName: event.name, timestamp: event.at,
    streak: typeof event.streak === 'number' ? event.streak : undefined }));
  state.reportEvents = state.feedItems.filter(item => item.type !== 'STREAK' && !hostIds.has(item.studentId));
  return state;
}

export function mergeSnapshotIntoState(
  previous: RoomState,
  snapshot: RoomSnapshot,
  userId: string,
  cursor: bigint,
  announcementId: string,
  storageFailed: boolean,
  initial: boolean,
  dismissedIds: ReadonlySet<string> = new Set(),
  clearedBeforeId = 0n,
): { state: RoomState; eventCursor: bigint; announcementId: string } {
  const state = snapshotToState(snapshot, userId, previous);
  const keepItem = (id: string): boolean => !dismissedIds.has(id) && BigInt(id) > clearedBeforeId;
  if (state.isHost) {
    const hostIds = new Set<string>([snapshot.hostId, ...snapshot.members.filter(m => m.isHost).map(m => m.userId)]);
    const prevReport = previous.reportEvents ?? (initial ? [] : previous.feedItems.filter(item => item.type !== 'STREAK'));
    const combinedReport = new Map([...prevReport, ...(state.reportEvents ?? [])]
      .filter(item => !hostIds.has(item.studentId))
      .map(item => [item.id, item]));
    state.reportEvents = Array.from(combinedReport.values()).slice(-5000);
  }
  if (!initial && state.isHost) {
    const combinedFeed = new Map([...previous.feedItems, ...state.feedItems].map(item => [item.id, item]));
    const deduped: typeof state.feedItems = [];
    const lastExitByStudent = new Map<string, number>();
    const lastReturnByStudent = new Map<string, number>();
    for (const item of Array.from(combinedFeed.values()).filter(i => keepItem(i.id))) {
      if (item.type === 'AWAY' || item.type === 'OFFLINE' || item.type === 'LEAVE') {
        const prevTs = lastExitByStudent.get(item.studentId) ?? 0;
        if (Math.abs(item.timestamp - prevTs) < 30_000) continue;
        lastExitByStudent.set(item.studentId, item.timestamp);
      } else if (item.type === 'RETURN' || item.type === 'ONLINE' || item.type === 'JOIN') {
        const prevTs = lastReturnByStudent.get(item.studentId) ?? 0;
        if (Math.abs(item.timestamp - prevTs) < 30_000) continue;
        lastReturnByStudent.set(item.studentId, item.timestamp);
      }
      deduped.push(item);
    }
    state.feedItems = deduped.slice(-100);
  } else {
    state.feedItems = state.feedItems.filter(item => keepItem(item.id));
  }
  if (storageFailed) state.error = 'Cihazda kayıt yapılamadı. Bu sayfayı kapatmadan bağlantınızı kontrol edin.';
  let nextCursor = cursor;
  for (const event of snapshot.events) {
    const id = BigInt(event.id);
    if (!initial && id > nextCursor) {
      if (event.type === 'STREAK' && typeof event.streak === 'number') {
        showRoomToast('🔥 Seri!', `${event.name} ${event.streak}'li seri yaptı!`);
      } else if (state.isHost && event.userId !== snapshot.hostId
        && event.type !== 'ONLINE' && event.type !== 'RETURN'
        && canUseInstitutionalFeature(appState.organization, 'classroom_manage')) {
        showRoomToast(roomEventLabels[event.type], event.name);
      }
    }
    if (id > nextCursor) nextCursor = id;
  }
  const announcement = snapshot.announcement;
  if (!initial && announcement && announcement.id !== announcementId && !state.isHost) {
    showRoomToast('Hoca duyurusu', announcement.text);
  }
  return { state, eventCursor: nextCursor, announcementId: announcement?.id ?? '' };
}

/** Only acknowledge the revisions sent: a new click during an HTTP request stays pending. */
export function acknowledgeAnswers(current: PendingAnswers, sent: PendingAnswers): PendingAnswers {
  return Object.fromEntries(Object.entries(current).filter(([id, change]) =>
    change.revision !== sent[id]?.revision));
}

export const roomEventLabels = {
  JOIN: 'Katıldı', LEAVE: 'Sınıftan ayrıldı', AWAY: 'Sınıftan ayrıldı',
  RETURN: 'Sınıfa döndü', OFFLINE: 'Sınıftan ayrıldı', ONLINE: 'Sınıfa döndü',
  STREAK: 'Seri yaptı',
} as const;
