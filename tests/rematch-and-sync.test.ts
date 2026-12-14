import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state, store } from '../src/app/state.ts';
import { handleSelectOpticalBubble, resetReviewSessionAnswers } from '../src/features/answers/marking.ts';
import { initLibrary } from '../src/features/library/library-model.ts';
import { filterQuestionsByMode } from '../src/shared/question-filter.ts';
import { parseProgressRow } from '../src/data/progress-validation.ts';
import { renderBatchMembersHtml } from '../src/features/classroom/multi-room-overview.ts';
import { RoomService } from '../src/features/classroom/room-service.ts';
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

test('toplu yönetim katılımcı listesi had sınırını aşanı kırmızı (is-sev-critical) ile en üste koyar ve Çıkar butonu gösterir', () => {
  const now = Date.now();
  const html = renderBatchMembersHtml(
    [
      { roomId: 'r1', roomName: '9-A', userId: 'u-good', name: 'İyi Talebe', online: true, visible: true, isHost: false, correct: 5, wrong: 0 },
      { roomId: 'r1', roomName: '9-A', userId: 'u-bad', name: 'Aşan Talebe', online: false, visible: false, isHost: false, correct: 1, wrong: 2 },
    ],
    [
      { roomId: 'r1', roomName: '9-A', userId: 'u-bad', name: 'Aşan Talebe', kind: 'JOIN', ts: now - 30 * 60_000 },
      { roomId: 'r1', roomName: '9-A', userId: 'u-bad', name: 'Aşan Talebe', kind: 'AWAY', ts: now - 25 * 60_000 },
    ],
    () => ({ allowanceMin: 5 }),
  );
  assert.match(html, /is-sev-critical/);
  assert.match(html, /data-batch-kick-user="u-bad"/);
  assert.ok(html.indexOf('Aşan Talebe') < html.indexOf('İyi Talebe'));
});

test('RoomService.removeMemberOptimistically katılımcıyı listeden anında siler', () => {
  const svc = new RoomService(false);
  const internal = svc as unknown as { state: ReturnType<RoomService['getState']> };
  internal.state = {
    ...svc.getState(),
    roomId: 'r1',
    participantCount: 2,
    studentStats: {
      u1: { id: 'u1', name: 'Ali', stars: 0, joinedAt: 0, lastSeenAt: 0, isOnline: true, visible: true, answers: {}, correctCount: 0, incorrectCount: 0 },
      u2: { id: 'u2', name: 'Veli', stars: 0, joinedAt: 0, lastSeenAt: 0, isOnline: true, visible: true, answers: {}, correctCount: 0, incorrectCount: 0 },
    },
  };
  svc.removeMemberOptimistically('u1');
  assert.equal(svc.getState().studentStats.u1, undefined);
  assert.ok(svc.getState().studentStats.u2);
  assert.equal(svc.getState().participantCount, 1);
});

test('kick_room_member migration her hocaya (is_org_staff) kovma yetkisi verir', () => {
  const sql = readFileSync('supabase/migrations/20261214130000_classroom_staff_kick_and_ai_points.sql', 'utf8');
  assert.match(sql, /classroom_private\.is_room_host\(p_room_id, v_uid\)/);
  assert.match(sql, /classroom_private\.is_org_staff\(v_uid, NULL\)/);
});
