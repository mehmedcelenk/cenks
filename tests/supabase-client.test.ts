import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSupabaseAvailable,
  getSupabaseConfig,
  setSupabaseConfigOverride,
  fetchQuestionsWithFallback,
  fetchQuestionByIdFromSupabase,
  fetchLocalSubjectJson,
  normalizePostgrestQuestions,
} from '../src/data/supabase-client.ts';
import type { Question } from '../src/data/question.ts';
import { parseQuestions } from '../src/data/question.ts';
import { parseScopedConcepts } from '../src/data/textbook.ts';

const dummyQuestion: Question = {
  id: 99999,
  subject: 'KLM',
  ders: 'KELAM – 1',
  soru: 'Test sorusu metni?',
  secenekler: { A: 'Şık A', B: 'Şık B', C: 'Şık C', D: 'Şık D' },
  dogru_cevap: 'B',
};

test('supabase-client: varsayılan ortamda Supabase pasiftir', () => {
  setSupabaseConfigOverride(null);
  assert.equal(isSupabaseAvailable(), false);
  assert.equal(getSupabaseConfig(), null);
});

test('supabase-client: setSupabaseConfigOverride ile geçici yapılandırma ayarlanır', () => {
  setSupabaseConfigOverride({
    url: 'https://test-project.supabase.co',
    anonKey: 'sample-anon-key-12345',
  });
  assert.equal(isSupabaseAvailable(), true);
  const cfg = getSupabaseConfig();
  assert.equal(cfg?.url, 'https://test-project.supabase.co');
  assert.equal(cfg?.anonKey, 'sample-anon-key-12345');
  setSupabaseConfigOverride(null);
});

test('fetchQuestionsWithFallback: Supabase yapılandırılmamışsa doğrudan yerel JSON yükler', async () => {
  setSupabaseConfigOverride(null);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url: string | URL | Request) => {
      assert.ok(String(url).includes('data/subjects/KLM.json'));
      return new Response(JSON.stringify([dummyQuestion]), { status: 200 });
    };

    const questions = await fetchQuestionsWithFallback('KLM');
    assert.equal(questions.length, 1);
    assert.equal(questions[0].id, 99999);
    assert.equal(questions[0].ders, 'KELAM – 1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchQuestionsWithFallback: CDN yerel JSON öncelikli yüklenir, Supabase sorgusu atılmaz', async () => {
  setSupabaseConfigOverride({
    url: 'https://mock.supabase.co',
    anonKey: 'mock-key',
  });

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes('data/subjects/KLM.json')) {
        return new Response(JSON.stringify([dummyQuestion]), { status: 200 });
      }
      throw new Error(`Beklenmeyen çağrı: ${urlStr}`);
    };

    const questions = await fetchQuestionsWithFallback('KLM');
    assert.equal(questions.length, 1);
    assert.equal(questions[0].id, 99999);
  } finally {
    setSupabaseConfigOverride(null);
    globalThis.fetch = originalFetch;
  }
});

test('fetchQuestionsWithFallback: yerel JSON başarısız olursa otomatik Supabase fallback devreye girer', async () => {
  setSupabaseConfigOverride({
    url: 'https://mock.supabase.co',
    anonKey: 'mock-key',
  });

  const originalFetch = globalThis.fetch;
  let fallbackInvoked = false;

  try {
    globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = String(url);
      if (urlStr.includes('data/subjects/KLM.json')) {
        return new Response('Not found', { status: 404, statusText: 'Not Found' });
      }
      if (urlStr.includes('/rest/v1/questions')) {
        const headers = init?.headers as Record<string, string>;
        assert.equal(headers?.apikey, 'mock-key');
        fallbackInvoked = true;
        return new Response(JSON.stringify([dummyQuestion]), { status: 200 });
      }
      throw new Error(`Beklenmeyen çağrı: ${urlStr}`);
    };

    const questions = await fetchQuestionsWithFallback('KLM');
    assert.ok(fallbackInvoked, 'Supabase fallback çağrılmış olmalı');
    assert.equal(questions.length, 1);
    assert.equal(questions[0].id, 99999);
  } finally {
    setSupabaseConfigOverride(null);
    globalThis.fetch = originalFetch;
  }
});

test('fetchQuestionByIdFromSupabase: yüklenmemiş sınıf sorusunu tekil ID ile getirir', async () => {
  setSupabaseConfigOverride({ url: 'https://mock.supabase.co', anonKey: 'mock-key' });
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
      assert.equal(String(url), 'https://mock.supabase.co/rest/v1/questions?id=eq.99999&limit=1');
      assert.equal((init?.headers as Record<string, string>)?.apikey, 'mock-key');
      return Response.json([dummyQuestion]);
    };
    const question = await fetchQuestionByIdFromSupabase(99999);
    assert.equal(question?.id, 99999);
    assert.equal(question?.ders, 'KELAM – 1');
  } finally {
    setSupabaseConfigOverride(null);
    globalThis.fetch = originalFetch;
  }
});

test('parseQuestions ve parseScopedConcepts: PostgREST null ve string numeric alanlarını güvenle normalize eder', () => {
  const rawPostgrestQuestions = [
    {
      id: 101,
      subject: 'KLM',
      ders: 'KELAM – 1',
      soru: 'PostgREST test sorusu?',
      secenekler: { A: 'A', B: 'B', C: 'C', D: 'D' },
      dogru_cevap: 'A',
      puan: '0.20',
      sinav_adi: null,
      sinav_kodu: null,
      ipucu: null,
      zorluk: null,
      alt_konu: null,
      soru_xray: null,
      secenekler_xray: null,
      dogru_nedeni: null,
    },
  ];

  const parsed = parseQuestions(normalizePostgrestQuestions(rawPostgrestQuestions));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 101);
  assert.equal(parsed[0].puan, 0.2);
  assert.equal(parsed[0].ipucu, undefined);
  assert.equal(parsed[0].alt_konu, undefined);
});
