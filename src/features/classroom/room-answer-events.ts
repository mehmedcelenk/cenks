import {
  onStateChange,
  type AnswerMarkedPayload,
  type AnswerRevokedPayload,
} from '../../app/state.ts';
import { roomService } from './room-service.ts';

const STREAK_MILESTONES = new Set([3, 5, 10, 15, 20]);

let initialized = false;
let currentStreak = 0;

function isAnswerMarkedPayload(value: unknown): value is AnswerMarkedPayload {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AnswerMarkedPayload>;
  return Number.isSafeInteger(candidate.qid) && typeof candidate.isCorrect === 'boolean';
}

function isAnswerRevokedPayload(value: unknown): value is AnswerRevokedPayload {
  if (!value || typeof value !== 'object') return false;
  return Number.isSafeInteger((value as Partial<AnswerRevokedPayload>).qid);
}

export function initRoomAnswerEvents(): void {
  if (initialized) return;
  initialized = true;
  const resetStreak = () => { currentStreak = 0; };
  onStateChange('study:changed', resetStreak);
  onStateChange('auth:signout', resetStreak);
  roomService.subscribe(room => { if (!room.roomId) currentStreak = 0; });

  onStateChange('answer:marked', (payload) => {
    if (!isAnswerMarkedPayload(payload)) return;
    if (!roomService.getState().roomId) return;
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
      roomService.revokeStudentAnswer(payload.qid);
    }
  });
}
