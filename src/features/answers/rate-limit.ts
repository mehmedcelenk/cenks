import { notifyStateChange, onStateChange } from '../../app/state.ts';
import { remove } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { SAME_QUESTION_MS, CROSS_QUESTION_MS } from '../../shared/answer-timing.ts';

const SPAM_WINDOW_MS = 2000;
const SPAM_ATTEMPT_COUNT = 3;
const SPAM_NOTICE_INTERVAL_MS = 10000;
let lastInteractionAt = 0;
let lastInteractedQid: number | null = null;
let rejectedAttempts: number[] = [];
let nextSpamNoticeAt = 0;

export function canMarkAnswer(qid: number): boolean {
  if (typeof document === 'undefined') return true;
  const now = Date.now();
  const minGap = lastInteractedQid === qid ? SAME_QUESTION_MS : CROSS_QUESTION_MS;

  if (lastInteractedQid !== null && now - lastInteractionAt < minGap) {
    recordRejectedAttempt(qid, now);
    return false;
  }

  lastInteractedQid = qid;
  lastInteractionAt = now;
  return true;
}

function recordRejectedAttempt(qid: number, now: number): void {
  if (now < nextSpamNoticeAt) return;
  rejectedAttempts = rejectedAttempts.filter(at => now - at < SPAM_WINDOW_MS);
  rejectedAttempts.push(now);
  if (rejectedAttempts.length < SPAM_ATTEMPT_COUNT) return;

  rejectedAttempts = [];
  nextSpamNoticeAt = now + SPAM_NOTICE_INTERVAL_MS;
  notifyStateChange('answer:spam', { qid });
}

export function initAnswerRateLimit(): void {
  if (typeof document === 'undefined') return;
  // Varsa eski kilit uyarısını ve depolama kaydını temizle
  remove(StorageKeys.ANSWER_LOCK_UNTIL);
  document.getElementById('answerRateWarning')?.remove();

  let notice: HTMLElement | null = null;
  let noticeTimeout: ReturnType<typeof setTimeout> | undefined;
  function clearNotice(): void {
    clearTimeout(noticeTimeout);
    notice?.remove();
    notice = null;
  }

  onStateChange('study:changed', clearNotice);
  onStateChange('answer:spam', () => {
    clearNotice();
    notice = document.createElement('div');
    notice.className = 'answer-rate-warning is-visible';
    notice.setAttribute('role', 'alert');
    notice.textContent = 'Şıklara çok hızlı tıklıyorsun. Cevaplamak için bir kez tıklaman yeterli.';
    document.body.appendChild(notice);
    noticeTimeout = setTimeout(clearNotice, 3500);
  });
}

onStateChange('study:changed', () => {
  lastInteractionAt = 0;
  lastInteractedQid = null;
  rejectedAttempts = [];
  nextSpamNoticeAt = 0;
});
