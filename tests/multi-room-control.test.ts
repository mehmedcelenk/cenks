import test from 'node:test';
import assert from 'node:assert/strict';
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
