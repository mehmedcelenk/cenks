import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state, store } from '../src/app/state.ts';
import {
  getOrganizationKey,
  isInstitutionalStaff,
  isOrganizationMembership,
  resolveAccountMode,
  type OrganizationMembership,
} from '../src/shared/entitlements.ts';
import { StorageKeys, progressKeys, progressStorageKey } from '../src/shared/storage-keys.ts';
import {
  applyOrganizationState,
  readCachedOrganization,
  writeCachedOrganization,
} from '../src/features/welcome/organization-cache.ts';
import { addStreakPoints } from '../src/features/gamification/streak.ts';
import { recordAnswerForCombo, resetComboState } from '../src/features/gamification/combo-toast.ts';
import { addToRematch } from '../src/features/library/library-model.ts';

function makeOrg(overrides: Partial<OrganizationMembership> = {}): OrganizationMembership {
  return {
    id: 'org-1',
    name: 'İBKK',
    inviteCode: 'IBKK2026',
    plan: 'institutional',
    planExpiresAt: null,
    role: 'teacher',
    joinedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear() { map.clear(); },
    getItem(key: string) { return map.get(key) ?? null; },
    key(index: number) { return Array.from(map.keys())[index] ?? null; },
    removeItem(key: string) { map.delete(key); },
    setItem(key: string, value: string) { map.set(key, value); },
  };
}

test('isInstitutionalStaff ve isOrganizationMembership yalnızca geçerli kurumsal personeli tanır', () => {
  const staffOwner = makeOrg({ role: 'owner' });
  const staffTeacher = makeOrg({ role: 'teacher' });
  const orgStudent = makeOrg({ role: 'student' });
  const freeOwner = makeOrg({ plan: 'free', role: 'owner' });

  assert.equal(isInstitutionalStaff(staffOwner), true);
  assert.equal(isInstitutionalStaff(staffTeacher), true);
  assert.equal(isInstitutionalStaff(orgStudent), false);
  assert.equal(isInstitutionalStaff(freeOwner), false);
  assert.equal(isInstitutionalStaff(null), false);

  assert.equal(isOrganizationMembership(staffTeacher), true);
  assert.equal(isOrganizationMembership({ id: '', name: 'X' }), false);
  assert.equal(isOrganizationMembership(null), false);

  assert.equal(resolveAccountMode(false, staffOwner), 'guest');
  assert.equal(resolveAccountMode(true, null), 'student');
  assert.equal(resolveAccountMode(true, freeOwner), 'student');
  assert.equal(resolveAccountMode(true, orgStudent), 'org_student');
  assert.equal(resolveAccountMode(true, staffOwner), 'org_staff');
  assert.equal(getOrganizationKey(null), '');
  assert.notEqual(getOrganizationKey(staffOwner), getOrganizationKey(orgStudent));
});

test('setProgressOwner hesap değişiminde sınıf ve kurumsal durumları temizler', () => {
  store.setIsRoomActive(true);
  store.setBookletFilterMode('institution');
  store.setContentViewMode('notes');
  store.setInstitutionStats({ 101: { wrongCount: 4, studentCount: 2 } });

  store.setProgressOwner('guest', true);

  assert.equal(state.isRoomActive, false);
  assert.equal(state.bookletFilterMode, 'all');
  assert.equal(state.contentViewMode, 'questions');
  assert.deepEqual(state.institutionStats, {});
  store.setProgressOwner('legacy', true);
});

test('ORGANIZATION_CACHE hesap bazlı izole edilir ve başka hesaba veya misafire sızmaz', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    assert.equal(progressKeys.has(StorageKeys.ORGANIZATION_CACHE), true);
    assert.notEqual(
      progressStorageKey(StorageKeys.ORGANIZATION_CACHE, 'account:staff-1'),
      progressStorageKey(StorageKeys.ORGANIZATION_CACHE, 'account:student-2'),
    );

    const staffOrg = makeOrg({ role: 'owner' });
    store.setProgressOwner('account:staff-1', true);
    writeCachedOrganization(staffOrg);
    assert.deepEqual(readCachedOrganization(), staffOrg);

    store.setProgressOwner('account:student-2', true);
    assert.equal(readCachedOrganization(), null);

    store.setProgressOwner('guest', true);
    assert.equal(readCachedOrganization(), null);

    store.setProgressOwner('account:staff-1', true);
    assert.deepEqual(readCachedOrganization(), staffOrg);
    writeCachedOrganization(null);
    assert.equal(readCachedOrganization(), null);
  } finally {
    store.setProgressOwner('legacy', true);
    store.setOrganization(null);
    globalThis.localStorage = prevStorage;
  }
});

test('kurumsal personel hesabında yıldız, seri ve rövanş verisi üretilmez', () => {
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = createMemoryStorage();
  try {
    store.setProgressOwner('account:teacher-1', true);
    store.setWaterStreak(0, false);
    store.setRematchQuestionIds([], false);
    resetComboState();

    applyOrganizationState(makeOrg({ role: 'teacher' }));
    addStreakPoints(5);
    assert.equal(state.waterStreak, 0);

    assert.equal(recordAnswerForCombo(true), null);
    assert.equal(recordAnswerForCombo(true), null);
    assert.equal(recordAnswerForCombo(true), null);

    addToRematch(101);
    assert.equal(state.rematchQuestionIds.size, 0);

    // Öğrenci rolünde normal şekilde çalışmaya devam eder
    applyOrganizationState(makeOrg({ role: 'student' }));
    addStreakPoints(4);
    assert.equal(state.waterStreak, 4);

    addToRematch(101);
    assert.equal(state.rematchQuestionIds.has(101), true);
  } finally {
    store.setWaterStreak(0, false);
    store.setRematchQuestionIds([], false);
    store.setProgressOwner('legacy', true);
    store.setOrganization(null);
    globalThis.localStorage = prevStorage;
  }
});

import {
  canAcceptRoomAnswerEvent,
  resetRoomAnswerGuard,
  ROOM_ANSWER_COOLDOWN_MS,
} from '../src/features/classroom/room-answer-events.ts';

test('canAcceptRoomAnswerEvent canlı sınıfta hızlı spam ve aynı soru tekrarını engeller', () => {
  resetRoomAnswerGuard();
  const t0 = 10_000;
  assert.equal(canAcceptRoomAnswerEvent(1, t0), true);
  // Aynı soru tekrar gönderilemez
  assert.equal(canAcceptRoomAnswerEvent(1, t0 + ROOM_ANSWER_COOLDOWN_MS + 100), false);
  // Cooldown dolmadan farklı soru da spam olarak engellenir
  assert.equal(canAcceptRoomAnswerEvent(2, t0 + 500), false);
  // Cooldown dolunca farklı soru kabul edilir
  assert.equal(canAcceptRoomAnswerEvent(2, t0 + ROOM_ANSWER_COOLDOWN_MS), true);
  resetRoomAnswerGuard();
});

test('rövanş sınıf kaydını hız sınırını koruyarak günceller', () => {
  resetRoomAnswerGuard();
  assert.equal(canAcceptRoomAnswerEvent(21, 1000), true);
  assert.equal(canAcceptRoomAnswerEvent(21, 1100, true), false);
  assert.equal(canAcceptRoomAnswerEvent(21, 1350, true), true);
  assert.equal(canAcceptRoomAnswerEvent(22, 1800, true), false);
  assert.equal(canAcceptRoomAnswerEvent(21, 3100, true), true);
  assert.equal(canAcceptRoomAnswerEvent(21, 5500), false);
  resetRoomAnswerGuard();
});

test('ekranda kabul edilen dokuzuncu cevap da oturuma gider', () => {
  resetRoomAnswerGuard();
  for (let id = 1; id <= 9; id++)
    assert.equal(canAcceptRoomAnswerEvent(id, id * 2200, true), true);
  resetRoomAnswerGuard();
});
