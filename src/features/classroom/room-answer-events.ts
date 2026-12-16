import {
  onStateChange,
  type AnswerMarkedPayload,
  type AnswerRevokedPayload,
} from '../../app/state.ts';
import { roomService } from './room-service.ts';

const STREAK_MILESTONES = new Set([3, 5, 10, 15, 20]);
export const ROOM_ANSWER_COOLDOWN_MS = 2000;
export const ROOM_BURST_WINDOW_MS = 30_000;
export const ROOM_BURST_MAX = 8;

let initialized = false;
let currentStreak = 0;
let lastAnswerEventAt = 0;
const loggedQuestionIds = new Set<number>();
const recentEventTimestamps: number[] = [];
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

/** Canlı sınıfta hızlı/tekrarlı cevap spam'ini ve burst hilesini engeller. */
export function canAcceptRoomAnswerEvent(qid: number, now = Date.now()): boolean {
  if (loggedQuestionIds.has(qid)) return false;
  if (revealedQuestionIds.has(qid)) return false;
  if (lastAnswerEventAt > 0 && now - lastAnswerEventAt < ROOM_ANSWER_COOLDOWN_MS) return false;
  while (recentEventTimestamps.length > 0 && now - recentEventTimestamps[0] > ROOM_BURST_WINDOW_MS) {
    recentEventTimestamps.shift();
  }
  if (recentEventTimestamps.length >= ROOM_BURST_MAX) return false;
  loggedQuestionIds.add(qid);
  recentEventTimestamps.push(now);
  lastAnswerEventAt = now;
  return true;
}

export function markRoomQuestionRevealed(qid: number): void {
  if (Number.isSafeInteger(qid)) revealedQuestionIds.add(qid);
}

export function resetRoomAnswerGuard(): void {
  currentStreak = 0;
  lastAnswerEventAt = 0;
  loggedQuestionIds.clear();
  recentEventTimestamps.length = 0;
  revealedQuestionIds.clear();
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
