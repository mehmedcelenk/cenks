import {
  onStateChange,
  type AnswerMarkedPayload,
  type AnswerRevokedPayload,
} from '../../app/state.ts';
import { SAME_QUESTION_MS, CROSS_QUESTION_MS } from '../../shared/answer-timing.ts';
import { roomService } from './room-service.ts';

const STREAK_MILESTONES = new Set([3, 5, 10, 15, 20]);
export const ROOM_ANSWER_COOLDOWN_MS = CROSS_QUESTION_MS;

let initialized = false;
let currentStreak = 0;
let lastAnswerEventAt = 0;
let lastQuestionId: number | null = null;
const loggedQuestionIds = new Set<number>();
const revealedQuestionIds = new Set<number>();

function isAnswerMarkedPayload(value: unknown): value is AnswerMarkedPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AnswerMarkedPayload>;
  return Number.isSafeInteger(candidate.qid) && typeof candidate.isCorrect === 'boolean';
}

function isAnswerRevokedPayload(value: unknown): value is AnswerRevokedPayload {
  if (!value || typeof value !== 'object') return false;
  return Number.isSafeInteger((value as Partial<AnswerRevokedPayload>).qid);
}

/** Canlı sınıfta hızlı/tekrarlı cevap spam'ini ve çift kaydı engeller. */
export function canAcceptRoomAnswerEvent(qid: number, now = Date.now(), rematch = false): boolean {
  if (!rematch && loggedQuestionIds.has(qid)) return false;
  if (revealedQuestionIds.has(qid)) return false;
  const gap = rematch && lastQuestionId === qid ? SAME_QUESTION_MS : ROOM_ANSWER_COOLDOWN_MS;
  if (lastQuestionId !== null && now - lastAnswerEventAt < gap) return false;
  lastQuestionId = qid;
  loggedQuestionIds.add(qid);
  lastAnswerEventAt = now;
  return true;
}

export function markRoomQuestionRevealed(qid: number): void {
  if (Number.isSafeInteger(qid)) revealedQuestionIds.add(qid);
}

export function resetRoomAnswerGuard(): void {
  currentStreak = 0;
  lastAnswerEventAt = 0;
  lastQuestionId = null;
  loggedQuestionIds.clear();
  revealedQuestionIds.clear();
}

export function initRoomAnswerEvents(): void {
  if (initialized) return;
  initialized = true;
  onStateChange('study:changed', resetRoomAnswerGuard);
  onStateChange('auth:signout', resetRoomAnswerGuard);
  let activeRoom: string | null = null;
  roomService.subscribe(room => {
    if (room.roomId !== activeRoom) resetRoomAnswerGuard();
    activeRoom = room.roomId;
  });

  onStateChange('answer:marked', (payload) => {
    if (!isAnswerMarkedPayload(payload)) return;
    if (!roomService.getState().roomId) return;
    if (!canAcceptRoomAnswerEvent(payload.qid, Date.now(), payload.isRematch)) return;
    if (!payload.isReview) {
      if (payload.isCorrect) {
        currentStreak += 1;
        if (STREAK_MILESTONES.has(currentStreak)) roomService.recordStreak(currentStreak);
      } else {
        currentStreak = 0;
      }
    }
    roomService.logStudentAnswer(payload.qid, payload.isCorrect, payload.isRematch);
  }, 20);
  onStateChange('answer:revoked', (payload) => {
    if (isAnswerRevokedPayload(payload)) {
      currentStreak = 0;
      loggedQuestionIds.delete(payload.qid);
      roomService.revokeStudentAnswer(payload.qid);
    }
  });
}
