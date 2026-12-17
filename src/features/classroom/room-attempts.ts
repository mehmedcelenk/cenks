import type { PendingAnswers } from './session-store.ts';

// RPC yalnızca 1–15 basamaklı sayısal anahtar kabul eder.
// Güncel cevap soru numarasında kalır. Önceki denemeler üst uçtan yer alır.
export function keepPreviousAnswer(
  qid: number,
  answers: Record<string, boolean>,
  pending: PendingAnswers,
  revision: number,
): void {
  const previous = pending[qid] ? pending[qid].value : answers[qid];
  if (typeof previous !== 'boolean') return;

  let slot = 999_999_999_999_999;
  while (slot in answers || slot in pending || slot === qid) slot--;
  pending[slot] = { value: previous, revision };
}
