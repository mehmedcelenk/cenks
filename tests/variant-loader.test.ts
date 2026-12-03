import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadVariantQuestions, mapVariantQuestions } from '../src/data/variant-loader.ts';
import { parseVariantQuestions } from '../src/data/variant-question.ts';
import { state, store } from '../src/app/state.ts';
import type { Question } from '../src/data/question.ts';

const parent: Question = { id: 123, subject: 'MAT', ders: 'MATEMATİK 1', soru: 'Eski', secenekler: { A: '1', B: '2', C: '3', D: '4' }, dogru_cevap: 'A', yil: '2024', soru_xray: '<b>old</b>' };
const row = { id: 'gen_123_1', parent_question_id: 123, subject: 'MAT', tema: 'futbol', soru: 'Yeni', secenekler: { A: 'a', B: 'b', C: 'c', D: 'd' }, dogru_cevap: 'B', varyant_tohumu: 1, source: 'test' };

test('varyant eşlemesi kaynak kimliği ve üst veriyi korur', () => {
  const [q] = mapVariantQuestions(parseVariantQuestions([row]), [parent], 'MAT');
  assert.equal(q.variant_id, row.id);
  assert.equal(q.parent_question_id, 123);
  assert.equal(q.id, -123001);
  assert.equal(q.yil, '2024');
  assert.equal(q.soru_xray, undefined);
  assert.equal(q.dogru_cevap, 'B');
  assert.throws(() => mapVariantQuestions(parseVariantQuestions([row]), [], 'MAT'));
  assert.throws(() => parseVariantQuestions([{ ...row, dogru_cevap: 'E' }]));
});
test('yükleyici 404 ve boş paketleri boş döndürür, hatalı veriyi reddeder', async () => {
  const response = (body: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(body), { status });
  assert.deepEqual(await loadVariantQuestions('MAT', [parent], response(null, 404)), []);
  assert.deepEqual(await loadVariantQuestions('MAT', [parent], response([])), []);
  assert.equal((await loadVariantQuestions('MAT', [parent], response([row]))).length, 1);
  await assert.rejects(loadVariantQuestions('MAT', [parent], response([{}])));
});
test('kaynak modu ve varyant havuzu state üzerinden yönetilir', () => {
  store.setQuestionSourceMode('variants');
  store.setVariantData([parent]);
  assert.equal(state.questionSourceMode, 'variants');
  assert.equal(state.variantData.length, 1);
  store.setQuestionSourceMode('original');
  store.setVariantData([]);
});
