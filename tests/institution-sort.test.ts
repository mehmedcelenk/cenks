import test from 'node:test';
import assert from 'node:assert/strict';
import { state, store } from '../src/app/state.ts';
import type { Question } from '../src/data/question.ts';
import { applyMultiFiltersAndSort, setActiveSortMode } from '../src/features/booklet/multi-filter.ts';
import { renderQuestionStatBadge } from '../src/features/booklet/card-stat-badge.ts';

const question: Question = {
  id: 1, ders: 'Matematik', soru: '2 + 2?', dogru_cevap: 'B',
  secenekler: { A: '3', B: '4', C: '5', D: '6' },
};

test('kurum sıralamasında oda ve kişisel cevaplar sıralamayı veya sayacı değiştirmez', () => {
  store.setIsRoomActive(true);
  store.setRoomQuestionStats({ 2: { wrong: 20, correct: 1 } });
  store.setUserMarkedChoices({ 2: 'A' }, false);
  store.setInstitutionStats({
    1: { totalCount: 35, choiceCounts: { A: 12, B: 23 } },
    2: { totalCount: 34, choiceCounts: { A: 11, B: 23 } },
  });
  const questions = [{ ...question, id: 2 }, question, { ...question, id: 3 }];
  setActiveSortMode('most-wrong');
  const sorted = applyMultiFiltersAndSort(questions, state);
  assert.deepEqual(sorted.map(q => q.id), [1, 2, 3]);
  assert.match(renderQuestionStatBadge(question), /12 Yanlış · 23 Doğru/);
  assert.doesNotMatch(renderQuestionStatBadge(questions[0]), /Oda:/);
  assert.equal(renderQuestionStatBadge(questions[2]), '');
  setActiveSortMode('default');
  assert.match(renderQuestionStatBadge(questions[0]), /Oda:/);
});
