import { onStateChange } from '../../app/state.ts';
import { remove } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

import { SAME_QUESTION_MS, CROSS_QUESTION_MS } from "../../shared/answer-timing.ts";
let lastInteractionAt = 0;
let lastInteractedQid: number | null = null;

export function canMarkAnswer(qid: number, _sourceEl?: Element | null): boolean {
  if (typeof document === 'undefined') return true;
  const now = Date.now();
  const minGap = (lastInteractedQid !== null && lastInteractedQid !== qid) ? CROSS_QUESTION_MS : SAME_QUESTION_MS;

  if (now - lastInteractionAt < minGap) {
    return false;
  }

  lastInteractedQid = qid;
  lastInteractionAt = now;
  return true;
}

export function initAnswerRateLimit(): void {
  if (typeof document === 'undefined') return;
  // Varsa eski kilit uyarısını ve depolama kaydını temizle
  remove(StorageKeys.ANSWER_LOCK_UNTIL);
  document.getElementById('answerRateWarning')?.remove();
}

onStateChange('study:changed', () => { lastInteractionAt = 0; lastInteractedQid = null; });
