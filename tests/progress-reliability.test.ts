import test from 'node:test';
import assert from 'node:assert/strict';
import { onStateChange, state, store } from '../src/app/state.ts';
import { checkUsernameAvailable } from '../src/data/supabase-auth.ts';
import { setSupabaseConfigOverride } from '../src/data/supabase-client.ts';
import { handleSignOut, saveActiveSession, scheduleCloudSync, syncCloudProgress, cancelCloudSync,
  refreshInstitutionStats } from '../src/features/welcome/cloud-sync.ts';

const originalFetch = globalThis.fetch;
const originalStorage = globalThis.localStorage;
let quotaFull = false;

test.beforeEach(() => {
  const values = new Map<string, string>();
  quotaFull = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem(key: string, value: string) {
      if (quotaFull) throw new DOMException('Full', 'QuotaExceededError');
      values.set(key, value);
    },
  } });
  setSupabaseConfigOverride({ url: 'https://mock.test', anonKey: 'test' });
  saveActiveSession({ accessToken: 'token', refreshToken: 'refresh', user: { id: 'first' } });
});

test.afterEach(() => {
  quotaFull = false;
  cancelCloudSync();
  saveActiveSession(null);
  globalThis.fetch = originalFetch;
  setSupabaseConfigOverride(null);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: originalStorage });
});

test('depolama doluyken cevap bellekte kalır, sonraki yazma tüm cevapları kaydeder', () => {
  const results: unknown[] = [];
  const off = onStateChange('answers:local-save', saved => results.push(saved));
  try {
    quotaFull = true;
    store.setUserMarkedChoice(12, 'A');
    assert.equal(state.userMarkedChoices[12], 'A');
    quotaFull = false;
    store.setUserMarkedChoice(13, 'B');
    assert.deepEqual(results, [false, true]);
    store.setUserMarkedChoices({}, false);
    saveActiveSession(null);
    saveActiveSession({ accessToken: 'token', refreshToken: 'refresh', user: { id: 'first' } });
    assert.deepEqual(state.userMarkedChoices, { 12: 'A', 13: 'B' });
  } finally {
    off();
  }
});

test('başarısız bulut kaydından sonra eski cevaplar geri yüklenmez', async () => {
  const methods: string[] = [];
  globalThis.fetch = async (_, init) => {
    methods.push(init?.method ?? 'GET');
    if (init?.method === 'POST') return new Response(null, { status: 503 });
    return Response.json([{ choices: { 11: 'D' } }]);
  };
  store.clearAllUserMarkedChoices();
  scheduleCloudSync(5000);
  await syncCloudProgress();
  assert.deepEqual(methods, ['POST']);
  assert.deepEqual(state.userMarkedChoices, {});
});

test('kurum değişirse eski istatistik yanıtı kullanılmaz', async () => {
  const org = { id: 'first', name: 'A', role: 'teacher', plan: 'institutional',
    inviteCode: 'TEST', planExpiresAt: null, joinedAt: '2026-01-01' } as const;
  store.setOrganization(org);
  let requested = false;
  globalThis.fetch = async () => {
    requested = true;
    store.setOrganization({ ...org, id: 'other' });
    return Response.json([{ question_id: 7, total_count: 1, choice_counts: { B: 1 } }]);
  };
  await refreshInstitutionStats();
  assert.equal(requested, true);
  assert.deepEqual(state.institutionStats, {});
});

test('kullanıcı adı denetiminde hata, geçersiz yanıt ve alınmış ad ayrılır', async () => {
  globalThis.fetch = async () => { throw new Error('offline'); };
  assert.equal(await checkUsernameAvailable('test'), null);
  globalThis.fetch = async () => new Response(null, { status: 503 });
  assert.equal(await checkUsernameAvailable('test'), null);
  globalThis.fetch = async () => Response.json('false');
  assert.equal(await checkUsernameAvailable('test'), null);
  for (const result of [false, true]) {
    globalThis.fetch = async () => Response.json(result);
    assert.equal(await checkUsernameAvailable('test'), result);
  }
});

test('bulut okunurken sıfırlanan cevaplar gecikmiş yanıttan geri gelmez', async () => {
  store.setUserMarkedChoice(11, 'D');
  let reads = 0;
  globalThis.fetch = async (_, init) => {
    if (init?.method === 'POST') return new Response(null, { status: 201 });
    reads++;
    store.clearAllUserMarkedChoices();
    scheduleCloudSync(5000);
    return Response.json([{ choices: { 11: 'D', 12: 'C' } }]);
  };
  await syncCloudProgress();
  assert.equal(reads, 1);
  assert.deepEqual(state.userMarkedChoices, { 12: 'C' });
});

test('ilerleme okunamadığında çıkış işlemi buluta boş cevap yazmaz', async () => {
  const methods: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('/user_progress')) methods.push(init?.method ?? 'GET');
    return new Response(null, { status: 503 });
  };
  await syncCloudProgress();
  await handleSignOut();
  assert.deepEqual(methods, ['GET']);
});
