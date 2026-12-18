import test from 'node:test';
import assert from 'node:assert/strict';
import { onStateChange, state, store } from '../src/app/state.ts';
import { handleSelectOpticalBubble } from '../src/features/answers/marking.ts';
import type { Choice, Question } from '../src/data/question.ts';

const question: Question = {
  id: 98761, ders: 'MATEMATİK – 1', soru: '2 + 2?',
  secenekler: { A: '3', B: '4', C: '5', D: '6' }, dogru_cevap: 'B',
};

for (const first of ['A', 'B'] as const) {
  test(`tek tıklamayla kaydedilen ${first} cevabı aynı/farklı şıkla kaldırılamaz veya değiştirilemez`, () => {
    store.setProgressOwner('legacy');
    store.setAllData([question]);
    store.setBookletQuestions([question]);
    store.clearAllUserMarkedChoices(false);
    let marked = 0;
    let revoked = 0;
    const offMarked = onStateChange('answer:marked', () => { marked++; });
    const offRevoked = onStateChange('answer:revoked', () => { revoked++; });
    try {
      handleSelectOpticalBubble(question.id, first);
      assert.equal(state.userMarkedChoices[question.id], first);
      for (const choice of [first, 'C', 'C', first] as Choice[]) {
        handleSelectOpticalBubble(question.id, choice);
        assert.equal(state.userMarkedChoices[question.id], first);
      }
      assert.equal(marked, 1);
      assert.equal(revoked, 0);
    } finally { offMarked(); offRevoked(); }
  });
}

test('depolamadan yüklenen cevap aynı veya farklı şıkla değiştirilemez', () => {
  store.setUserMarkedChoices({ [question.id]: 'A' }, false);
  handleSelectOpticalBubble(question.id, 'A');
  handleSelectOpticalBubble(question.id, 'B');
  assert.equal(state.userMarkedChoices[question.id], 'A');
});
