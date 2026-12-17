import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderBatchMembersHtml } from '../src/features/classroom/multi-room-overview.ts';
import { RoomService } from '../src/features/classroom/room-service.ts';
import {
  applyBatchRoomSettings,
  getRoomControlSettings,
  renderBatchControlBarHtml,
} from '../src/features/classroom/multi-room-control.ts';
import { renderLeaderboardHtml } from '../src/features/classroom/leaderboard-view.ts';

test('applyBatchRoomSettings persists reset timer and break across multiple rooms', () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  });

  const now = 1_700_000_000_000;
  applyBatchRoomSettings(['room-a', 'room-b'], { reportResetAt: now, breakUntil: now + 600_000 });
  assert.equal(getRoomControlSettings('room-a').reportResetAt, now);
  assert.equal(getRoomControlSettings('room-b').breakUntil, now + 600_000);
  assert.deepEqual(getRoomControlSettings('room-c'), {});

  applyBatchRoomSettings(['room-b'], { breakUntil: null });
  assert.equal(getRoomControlSettings('room-b').breakUntil, null);
  assert.equal(getRoomControlSettings('room-b').reportResetAt, now);
});

test('renderBatchControlBarHtml renders room chips and toggles disabled state', () => {
  const rooms = [
    { roomId: 'r1', roomName: 'İBKK 1', participantCount: 12, hostId: 'h1', createdAt: '' },
    { roomId: 'r2', roomName: 'İBKK 2', participantCount: 8, hostId: 'h1', createdAt: '' },
  ];
  const htmlEmpty = renderBatchControlBarHtml(rooms, new Set());
  assert.match(htmlEmpty, /data-batch-action="reset-timer" disabled/);
  const htmlSel = renderBatchControlBarHtml(rooms, new Set(['r1']));
  assert.match(htmlSel, /data-batch-room="r1" aria-pressed="true"/);
  assert.doesNotMatch(htmlSel, /data-batch-action="reset-timer" disabled/);
});

test('leaderboard kick menu does not block event bubbling on details wrapper', () => {
  const html = renderLeaderboardHtml([
    {
      id: 'stu-1',
      name: 'Ali Yılmaz (@ali)',
      isHost: false,
      online: true,
      away: false,
      idle: false,
      stars: 10,
      correctCount: 5,
      incorrectCount: 1,
      answers: {},
    },
  ], 'host-1', true);
  assert.match(html, /<details class="stat-more-menu">/);
  assert.doesNotMatch(html, /<details class="stat-more-menu" onclick=/);
  assert.match(html, /data-action="room-kick-member"/);
  assert.match(html, /data-action="room-reset-member"/);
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

test('kick_room_member yalnız oda yetkilisine izin verir ve diğer yöneticileri korur', () => {
  const sql = readFileSync('supabase/migrations/20261217223000_scope_room_kick.sql', 'utf8');
  assert.match(sql, /classroom_private\.is_room_host\(p_room_id, v_uid\)/);
  assert.match(sql, /classroom_private\.is_room_host\(p_room_id, p_target_user_id\)/);
  assert.doesNotMatch(sql, /classroom_private\.is_org_staff\(v_uid, NULL\)/);
});
