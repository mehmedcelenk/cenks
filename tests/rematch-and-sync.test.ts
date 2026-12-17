import test from 'node:test';
import assert from 'node:assert/strict';
import { state, store } from '../src/app/state.ts';
import { handleSelectOpticalBubble, resetReviewSessionAnswers } from '../src/features/answers/marking.ts';
import { initLibrary } from '../src/features/library/library-model.ts';
import { filterQuestionsByMode } from '../src/shared/question-filter.ts';
import { parseProgressRow } from '../src/data/progress-validation.ts';
import type { Question } from '../src/data/question.ts';

const SAMPLE_Q: Question = {
  id: 99001,
  ders: 'TARİH 1',
  soru: 'Örnek soru',
  secenekler: { A: 'Yanlış', B: 'Doğru', C: 'Yanlış 2', D: 'Yanlış 3' },
  dogru_cevap: 'B',
  yil: '2025',
  donem: '1. Dönem',
};

test('rövanş modunda doğru cevap verilince soru rövanş listesinden düşer', () => {
  initLibrary();
  resetReviewSessionAnswers();
  store.setProgressOwner('guest', true);
  store.setOrganization(null);
  store.setAllData([SAMPLE_Q]);
  store.setBookletQuestions([SAMPLE_Q]);
  store.setBookletFilterMode('rematch');
  store.setUserMarkedChoices({ [SAMPLE_Q.id]: 'A' }, false);
  store.setRematchQuestionIds([SAMPLE_Q.id], false);

  assert.equal(
    filterQuestionsByMode([SAMPLE_Q], 'rematch', state.userMarkedChoices, new Set(state.rematchQuestionIds)).length,
    1,
  );

  handleSelectOpticalBubble(SAMPLE_Q.id, 'B');
  handleSelectOpticalBubble(SAMPLE_Q.id, 'B');

  assert.equal(state.userMarkedChoices[SAMPLE_Q.id], 'B');
  assert.equal(state.rematchQuestionIds.has(SAMPLE_Q.id), false);
  assert.equal(
    filterQuestionsByMode([SAMPLE_Q], 'rematch', state.userMarkedChoices, new Set(state.rematchQuestionIds)).length,
    0,
  );
});

test('parseProgressRow ai_points alanını doğrular ve döndürür', () => {
  const parsed = parseProgressRow({
    choices: { '1': 'A' },
    starred: [1],
    rematch: [2],
    eliminated_choices: {},
    responsible_courses: { AOIHL: ['TARİH 1'] },
    stars: 399,
    ai_points: 4099,
  });
  assert.ok(parsed);
  assert.equal(parsed.stars, 399);
  assert.equal(parsed.points, 4099);
  assert.deepEqual(parsed.rematch, [2]);
});
