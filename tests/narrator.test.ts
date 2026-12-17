import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/narrate.ts';
import { lessonSteps } from '../src/features/narrator/lesson.ts';
import { diagramFrom } from '../src/features/narrator/diagram.ts';
import type { Question } from '../src/data/question.ts';

const question: Question = {
  id: 44, ders: 'Matematik', soru: 'İki katı altı olan sayı kaçtır?',
  dogru_cevap: 'C', secenekler: { A: '1', B: '2', C: '3', D: '4', E: '5' },
};
const plan = {
  answer: 'C', focus: 'İki katı', steps: [{ say: 'İkiye bölelim.', write: '6 ÷ 2 = 3' }],
  reasons: { A: 'İki eder.', B: 'Dört eder.', C: 'Altı eder.', D: 'Sekiz eder.', E: 'On eder.' },
};

test('anlatıcı doğru şıkkı açıklayıp diğer tüm şıklara geçer', () => {
  const steps = lessonSteps(question, plan);
  assert.equal(steps?.[0].say, question.soru);
  assert.equal(steps?.[1].focus, 'İki katı');
  assert.deepEqual(steps?.slice(2).map(s => s.letter), ['C', 'A', 'B', 'D', 'E']);
  assert.equal(lessonSteps(question, { ...plan, answer: 'A' }), null);
  assert.equal(lessonSteps(question, { ...plan, uncertain: true }), null);
  assert.equal(lessonSteps(question, { ...plan, reasons: { C: 'OK' } }), null);
  assert.equal(lessonSteps(question, { ...plan, steps: [{}] }), null);
  assert.equal(diagramFrom({ kind: 'fraction', labels: ['1', '0'] }), undefined);
  assert.equal(diagramFrom({ kind: 'svg', labels: [] }), undefined);
  assert.equal(diagramFrom({ kind: 'triangle', labels: ['30°', '50°', '?'] })?.kind, 'triangle');
});

test('anlatım giriş ve sınıf denetiminden sonra yalnız sunucudaki soruyu modele yollar', async t => {
  const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', GEMINI_API_KEY: 'private' };
  const request = (token: string) => new Request('https://app.test/api/narrate?id=44', {
    method: 'POST', headers: { Authorization: token }, body: 'istemcinin gönderdiği özel veri',
  });
  let inRoom = true;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'student-test' });
    if (url.includes('/classroom_members?')) return Response.json(inRoom ? [{ classroom_rooms: { host_id: 'other' } }] : []);
    if (url.includes('/questions?')) {
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer example');
      return Response.json([question]);
    }
    calls++;
    assert.match(String(init.body), /İki katı/);
    assert.doesNotMatch(String(init.body), /student-test|özel veri|Bearer|service/);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] } }] });
  });
  assert.equal((await onRequestPost({ request: request(''), env })).status, 401);
  assert.equal((await onRequestPost({ request: request('Bearer example'), env })).status, 403);
  assert.equal(calls, 0);
  inRoom = false;
  const response = await onRequestPost({ request: request('Bearer example'), env });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), plan);
  assert.equal(calls, 1);
});
