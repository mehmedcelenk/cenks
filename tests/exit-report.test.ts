import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExitReport, formatDurationTr } from '../src/features/classroom/exit-report.ts';
import { emptyRoomState } from '../src/features/classroom/room-model.ts';

test('buildExitReport gir-çık sürelerini biriktirir ve en çok çıkandan sıralar', () => {
  const now = 1_700_000_000_000;
  const state = emptyRoomState();
  state.studentStats = {
    s1: { id: 's1', name: 'Ahmet', stars: 0, correctCount: 0, incorrectCount: 0, joinedAt: now - 60000, lastSeenAt: now, isOnline: true, visible: true, answers: {} },
    s2: { id: 's2', name: 'Ali', stars: 0, correctCount: 0, incorrectCount: 0, joinedAt: now - 60000, lastSeenAt: now, isOnline: true, visible: true, answers: {} },
  };
  state.feedItems = [
    { id: '1', type: 'AWAY', studentId: 's1', studentName: 'Ahmet', timestamp: now - 20000 },
    { id: '2', type: 'RETURN', studentId: 's1', studentName: 'Ahmet', timestamp: now - 15000 },
    { id: '3', type: 'AWAY', studentId: 's1', studentName: 'Ahmet', timestamp: now - 14000 },
    { id: '4', type: 'RETURN', studentId: 's1', studentName: 'Ahmet', timestamp: now - 4000 },
  ];

  const report = buildExitReport(state, now);
  assert.equal(report[0]?.name, 'Ahmet');
  assert.equal(report[0]?.exitCount, 2);
  assert.equal(report[0]?.totalAwayMs, 15000);
  assert.equal(report[0]?.maxAwayMs, 10000);
  assert.equal(report[0]?.severity, 'good');
  assert.equal(report[1]?.name, 'Ali');
  assert.equal(report[1]?.exitCount, 0);
  assert.equal(report[1]?.severity, 'good');
  assert.equal(formatDurationTr(75000), '1 dk 15 sn');
});

test('buildExitReport paket bitmeden kırmızı vermez; paket bitince 2x aşımı kritik yapar', () => {
  const now = 1_700_000_000_000;
  const state = emptyRoomState();
  state.studentStats = {
    s1: { id: 's1', name: 'Veli', stars: 0, correctCount: 0, incorrectCount: 0, joinedAt: now - 3_600_000, lastSeenAt: now, isOnline: true, visible: true, answers: {} },
  };
  state.feedItems = [
    { id: '1', type: 'AWAY', studentId: 's1', studentName: 'Veli', timestamp: now - 500_000 },
    { id: '2', type: 'RETURN', studentId: 's1', studentName: 'Veli', timestamp: now - 100_000 },
  ];
  // 400 sn > 3 dk (180 sn) * 2 = 360 sn -> paket bitince critical
  const finished = buildExitReport(state, now);
  assert.equal(finished[0]?.severity, 'critical');
});
