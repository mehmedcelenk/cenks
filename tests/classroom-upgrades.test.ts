import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoomJoinUrl } from '../src/features/classroom/room-qr.ts';
import { renderLeaderboardHtml, sortLeaderboard } from '../src/features/classroom/leaderboard-view.ts';
import { emptyRoomState, mergeSnapshotIntoState } from '../src/features/classroom/room-model.ts';
import type { RoomSnapshot } from '../src/data/classroom.ts';
import type { StudentStats } from '../src/features/classroom/types.ts';

function makeStudent(overrides: Partial<StudentStats> = {}): StudentStats {
  return {
    id: 'u1',
    name: 'Ali',
    stars: 0,
    correctCount: 0,
    incorrectCount: 0,
    joinedAt: 1000,
    lastSeenAt: 2000,
    isOnline: true,
    visible: true,
    answers: {},
    ...overrides,
  };
}

test('buildRoomJoinUrl oturum ID ile ?oda= linki üretir', () => {
  assert.equal(
    buildRoomJoinUrl('11111111-1111-4111-8111-111111111111', 'https://cenks.hiyel.studio/'),
    'https://cenks.hiyel.studio/?oda=11111111-1111-4111-8111-111111111111',
  );
});

test('renderLeaderboardHtml doğru sayısına göre sıralar ve kat bilgisini gizler', () => {
  const ranked = sortLeaderboard([
    makeStudent({ id: 's1', name: 'Zeynep', stars: 0, correctCount: 2, incorrectCount: 1 }),
    makeStudent({ id: 's2', name: 'Kerem', stars: 300, correctCount: 5, incorrectCount: 0 }),
  ]);
  assert.equal(ranked[0].id, 's2');
  const html = renderLeaderboardHtml(ranked, 's1');
  assert.match(html, /#1/);
  assert.match(html, /@kerem/);
  assert.doesNotMatch(html, /2\. Kat/);
  assert.match(html, /@zeynep/);
  assert.doesNotMatch(html, /Arz/);
  assert.match(html, />5<.*>5<.*>0</);

  const hostHtml = renderLeaderboardHtml(ranked, 'host-1', true);
  assert.match(hostHtml, /Kerem/);
  assert.match(hostHtml, /Zeynep/);
});

test('mergeSnapshotIntoState silinen ve temizlenen bildirimleri geri getirmez', () => {
  const snapshot: RoomSnapshot = {
    roomId: 'r1',
    roomName: '12-A',
    hostId: 'host-1',
    closed: false,
    participantCount: 2,
    sequence: 2,
    announcement: null,
    members: [
      { userId: 'host-1', name: 'Hoca', visible: true, online: true, joinedAt: 1, lastSeenAt: 2, answers: {}, stars: 50 },
      { userId: 'stu-1', name: 'Ayşe', visible: true, online: true, joinedAt: 1, lastSeenAt: 2, answers: { '1': true }, stars: 100 },
    ],
    events: [
      { id: '1', type: 'JOIN', userId: 'stu-1', name: 'Ayşe', at: 1000 },
      { id: '2', type: 'AWAY', userId: 'stu-1', name: 'Ayşe', at: 2000 },
      { id: '3', type: 'STREAK', userId: 'stu-1', name: 'Ayşe', at: 3000, streak: 3 },
    ],
  };

  const merged = mergeSnapshotIntoState(
    emptyRoomState(),
    snapshot,
    'host-1',
    0n,
    '',
    false,
    true,
    new Set(['2']),
    1n,
  );
  assert.deepEqual(merged.state.feedItems.map(i => i.id), ['3']);
  assert.equal(merged.state.feedItems[0].streak, 3);
  assert.equal(merged.state.studentStats['stu-1'].stars, 100);
});
