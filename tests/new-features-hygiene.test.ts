import test from 'node:test';
import assert from 'node:assert/strict';
import { findQuestionById, state, store } from '../src/app/state.ts';
import { setSupabaseConfigOverride } from '../src/data/supabase-client.ts';
import {
  fetchOrganizationJoinRequests,
  requestJoinOrganization,
  resolveOrganizationJoinRequest,
  searchOrganizations,
} from '../src/data/organization-requests.ts';
import type { Question } from '../src/data/question.ts';
import type { AuthSession } from '../src/data/supabase-auth.ts';
import { showSiteQr } from '../src/features/appearance/site-qr.ts';
import { getBaseSubject } from '../src/shared/subject-base.ts';
import { buildStudyMetrics } from '../src/shared/study-metrics.ts';

const MOCK_SESSION: AuthSession = {
  accessToken: 'token-1',
  refreshToken: 'refresh-1',
  user: { id: 'u-1', username: 'test', displayName: 'Test' },
};

test('organization-requests: ağ/zaman aşımı hataları yakalanır, throw etmez', async () => {
  const prevFetch = globalThis.fetch;
  setSupabaseConfigOverride({ url: 'https://mock.supabase.co', anonKey: 'anon' });
  globalThis.fetch = (async () => {
    throw new DOMException('Timed out', 'TimeoutError');
  }) as typeof fetch;
  try {
    assert.deepEqual(await searchOrganizations(MOCK_SESSION, 'İBKK'), []);
    assert.equal(await requestJoinOrganization(MOCK_SESSION, 'org-1'), false);
    assert.deepEqual(await fetchOrganizationJoinRequests(MOCK_SESSION), []);
    assert.equal(await resolveOrganizationJoinRequest(MOCK_SESSION, 'req-1', true), false);
  } finally {
    globalThis.fetch = prevFetch;
    setSupabaseConfigOverride(null);
  }
});

test('setProgressOwner questionSourceMode ve variantData durumunu sıfırlar', () => {
  const sampleVariant: Question = {
    id: -101001,
    subject: 'MAT',
    ders: 'MATEMATİK 1',
    soru: 'Varyant',
    secenekler: { A: '1', B: '2', C: '3', D: '4' },
    dogru_cevap: 'A',
  };
  try {
    store.setQuestionSourceMode('variants');
    store.setVariantData([sampleVariant]);
    assert.equal(state.questionSourceMode, 'variants');
    assert.equal(state.variantData.length, 1);
    store.setProgressOwner('guest');
    assert.equal(state.questionSourceMode, 'original');
    assert.deepEqual(state.variantData, []);
  } finally {
    store.setQuestionSourceMode('original');
    store.setVariantData([]);
  }
});

test('findQuestionById hem negatif varyant hem pozitif orijinal kimlikleri çözer', () => {
  const orig: Question = {
    id: 555,
    subject: 'MAT',
    ders: 'MATEMATİK 1',
    soru: 'Orijinal',
    secenekler: { A: '1', B: '2', C: '3', D: '4' },
    dogru_cevap: 'B',
  };
  const variant: Question = { ...orig, id: -555001, soru: 'Varyant' };
  const prevAll = state.allData;
  const prevVar = state.variantData;
  const prevBooklet = state.bookletQuestions;
  try {
    store.setAllData([orig]);
    store.setVariantData([variant]);
    store.setBookletQuestions([]);
    assert.equal(findQuestionById(555)?.soru, 'Orijinal');
    assert.equal(findQuestionById(-555001)?.soru, 'Varyant');
    assert.equal(findQuestionById(999999), undefined);
  } finally {
    store.setAllData(prevAll);
    store.setVariantData(prevVar);
    store.setBookletQuestions(prevBooklet);
  }
});

test('buildStudyMetrics negatif varyant kimliklerini çözülmemiş sayaçlara katmaz', () => {
  const matQ: Question = {
    id: 10,
    subject: 'MAT',
    ders: 'MATEMATİK 1',
    soru: 'Soru',
    secenekler: { A: '1', B: '2', C: '3', D: '4' },
    dogru_cevap: 'A',
  };
  const cache = new Map<string, readonly Question[]>([['MAT', [matQ]]]);
  const metrics = buildStudyMetrics(
    { 10: 'A', [-10001]: 'B', [-10002]: 'C' },
    new Set(),
    cache,
    [{ id: 'MAT', name: 'Matematik', icon: '📐' }],
    [],
  );
  assert.equal(metrics.totalSolved, 1);
  assert.equal(metrics.unresolvedCount, 0);
});

test('getBaseSubject önekli ve çoklu dönemli ders kodlarını kök branşa indirger', () => {
  assert.equal(getBaseSubject('TYT_MAT'), 'MAT');
  assert.equal(getBaseSubject('AYT_EDB'), 'TDE');
  assert.equal(getBaseSubject('AYT_TAR1'), 'TAR');
  assert.equal(getBaseSubject('AYT_COG2'), 'COG');
  assert.equal(getBaseSubject('FIZ'), 'FIZ');
});

test('showSiteQr oda/kurum karekod dialoglarıyla sınıf çakışması yaşamaz', async () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const created: Array<{ className: string; dataset: Record<string, string>; style: Record<string, string>; attrs: Record<string, string>; innerHTML: string }> = [];
  const makeEl = () => {
    const el = {
      className: '',
      dataset: {} as Record<string, string>,
      style: {} as Record<string, string>,
      attrs: {} as Record<string, string>,
      innerHTML: '',
      setAttribute(k: string, v: string) { el.attrs[k] = v; },
      querySelector() { return { addEventListener() {}, focus() {} }; },
      querySelectorAll() { return []; },
      addEventListener() {},
      remove() {},
    };
    created.push(el);
    return el;
  };
  Object.defineProperty(globalThis, 'window', { value: { innerWidth: 1200, innerHeight: 800 }, configurable: true });
  Object.defineProperty(globalThis, 'document', {
    value: {
      querySelectorAll() { return []; },
      createElement() { return makeEl(); },
      body: { appendChild() {} },
    },
    configurable: true,
  });
  try {
    await showSiteQr();
    const win = created.find(d => d.className.includes('floating-qr-win'));
    assert.ok(win);
    assert.equal(win.dataset.floatingQrId, 'site-qr');
  } finally {
    Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true });
    Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true });
  }
});
