import { readJson, remove, removeSession, writeJson } from '../../app/storage.ts';
import { StorageKeys, type ClassroomPendingKey, type ClassroomReportKey } from '../../shared/storage-keys.ts';
import type { RoomFeedItem } from './types.ts';

export interface RoomSession {
  userId: string;
  roomId: string;
  roomName: string;
  connectionId: string;
  sequence: number;
}
export interface PendingAnswer { value: boolean | null; revision: number }
export type PendingAnswers = Record<string, PendingAnswer>;

function isRoomSession(value: unknown): value is RoomSession | null {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return ['userId', 'roomId', 'roomName', 'connectionId'].every(k => typeof v[k] === 'string' && v[k] !== '')
    && Number.isSafeInteger(v.sequence) && Number(v.sequence) >= 0;
}

export function loadRoomSession(userId: string): RoomSession | null {
  const saved = readJson<RoomSession | null>(StorageKeys.CLASSROOM_TAB, isRoomSession, null);
  return saved?.userId === userId ? saved : null;
}

export function saveRoomSession(session: RoomSession): boolean {
  return writeJson(StorageKeys.CLASSROOM_TAB, session);
}

export function clearRoomSession(): void {
  remove(StorageKeys.CLASSROOM_TAB);
  removeSession(StorageKeys.CLASSROOM_TAB);
}

function pendingKey(userId: string, roomId: string): ClassroomPendingKey {
  return `${StorageKeys.CLASSROOM_PENDING_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(roomId)}`;
}

function isPending(value: unknown): value is PendingAnswers {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([id, entry]) => {
    if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) || !entry || typeof entry !== 'object') return false;
    const p = entry as Record<string, unknown>;
    return (typeof p.value === 'boolean' || p.value === null)
      && Number.isSafeInteger(p.revision) && Number(p.revision) >= 0;
  });
}

export function loadPendingAnswers(userId: string, roomId: string): PendingAnswers {
  return readJson(pendingKey(userId, roomId), isPending, {});
}

export function savePendingAnswers(userId: string, roomId: string, pending: PendingAnswers): boolean {
  return writeJson(pendingKey(userId, roomId), pending);
}

function reportKey(roomId: string): ClassroomReportKey {
  return `${StorageKeys.CLASSROOM_REPORT_PREFIX}${encodeURIComponent(roomId)}`;
}

function isReportEvents(value: unknown): value is RoomFeedItem[] {
  return Array.isArray(value) && value.every(item => item && typeof item === 'object'
    && typeof (item as RoomFeedItem).id === 'string' && typeof (item as RoomFeedItem).studentId === 'string'
    && typeof (item as RoomFeedItem).timestamp === 'number');
}

export function loadRoomReportEvents(roomId: string): RoomFeedItem[] {
  return readJson(reportKey(roomId), isReportEvents, []);
}

export function saveRoomReportEvents(roomId: string, events: readonly RoomFeedItem[]): boolean {
  return writeJson(reportKey(roomId), events.slice(-5000));
}
