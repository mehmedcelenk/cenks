import {
  onStateChange,
  type AnswerMarkedPayload,
  type AnswerRevokedPayload,
} from '../../app/state.ts';
import { roomService } from './room-service.ts';

const STREAK_MILESTONES = new Set([3, 5, 10, 15, 20]);
export const ROOM_ANSWER_COOLDOWN_MS = 2000;

let initialized = false;
let currentStreak = 0;
let lastAnswerEventAt = 0;
const loggedQuestionIds = new Set<number>();

function isAnswerMarkedPayload(value: unknown): value is AnswerMarkedPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AnswerMarkedPayload>;
  return Number.isSafeInteger(candidate.qid) && typeof candidate.isCorrect === 'boolean';
}

function isAnswerRevokedPayload(value: unknown): value is AnswerRevokedPayload {
  if (!value || typeof value !== 'object') return false;
  return Number.isSafeInteger((value as Partial<AnswerRevokedPayload>).qid);
}

/** Canlı sınıfta hızlı/tekrarlı cevap spam'ini engeller. */
export function canAcceptRoomAnswerEvent(qid: number, now = Date.now()): boolean {
  if (loggedQuestionIds.has(qid)) return false;
  if (lastAnswerEventAt > 0 && now - lastAnswerEventAt < ROOM_ANSWER_COOLDOWN_MS) return false;
  loggedQuestionIds.add(qid);
  lastAnswerEventAt = now;
  return true;
}

export function resetRoomAnswerGuard(): void {
  currentStreak = 0;
  lastAnswerEventAt = 0;
  loggedQuestionIds.clear();
}

export function initRoomAnswerEvents(): void {
  if (initialized) return;
  initialized = true;
  onStateChange('study:changed', resetRoomAnswerGuard);
  onStateChange('auth:signout', resetRoomAnswerGuard);
  roomService.subscribe(room => { if (!room.roomId) resetRoomAnswerGuard(); });

  onStateChange('answer:marked', (payload) => {
    if (!isAnswerMarkedPayload(payload)) return;
    if (!roomService.getState().roomId) return;
    if (!canAcceptRoomAnswerEvent(payload.qid)) return;
    if (!payload.isReview) {
      if (payload.isCorrect) {
        currentStreak += 1;
        if (STREAK_MILESTONES.has(currentStreak)) roomService.recordStreak(currentStreak);
      } else {
        currentStreak = 0;
      }
    }
    roomService.logStudentAnswer(payload.qid, payload.isCorrect);
  }, 20);
  onStateChange('answer:revoked', (payload) => {
    if (isAnswerRevokedPayload(payload)) {
      currentStreak = 0;
      loggedQuestionIds.delete(payload.qid);
      roomService.revokeStudentAnswer(payload.qid);
    }
  });
}
