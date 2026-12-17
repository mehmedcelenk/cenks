import test from 'node:test';
import assert from 'node:assert/strict';
import { mayBroadcast } from '../functions/lib/classroom-access.ts';
import { attendanceGroups } from '../src/features/classroom/attendance.ts';
import { emptyRoomState } from '../src/features/classroom/room-model.ts';
import { buildExitReportInBounds } from '../src/features/classroom/exit-report.ts';

test('duyuru için hedef oda veya kuruma bağlı yetki gerekir', async t => {
  const db = { url: 'https://db.test', headers: {} };
  const room = '00000000-0000-4000-8000-000000000001';
  const org = '00000000-0000-4000-8000-000000000002';
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.includes('/classroom_rooms?')) return Response.json([{ host_id: 'owner', organization_id: org }]);
    if (url.includes('/organization_members?')) {
      assert.match(url, /role=in.\(teacher,owner\)/);
      assert.ok(url.includes('organization_id=eq.' + org));
      if (url.includes('user_id=eq.staff')) return Response.json([{ organizations: { plan_expires_at: null } }]);
    }
    return Response.json([]);
  });
  assert.equal(await mayBroadcast(db, 'owner', room, ''), true);
  assert.equal(await mayBroadcast(db, 'staff', room, ''), true);
  assert.equal(await mayBroadcast(db, 'staff', '', org), true);
  assert.equal(await mayBroadcast(db, 'other', room, ''), false);
  assert.equal(await mayBroadcast(db, 'other', '', org), false);
  assert.equal(await mayBroadcast(db, 'owner', room, org), false);
});

test('bağlantı, arka plan, çıkış ve geri dönüş ayrı izlenir', () => {
  const room = emptyRoomState();
  const member = { id: '1', name: 'A', joinedAt: 1, lastSeenAt: 10, isOnline: false, visible: false,
    answers: {}, stars: 0, correctCount: 0, incorrectCount: 0 };
  room.studentStats = { '1': member, '2': { ...member, id: '2', isOnline: true } };
  const events = ['OFFLINE', 'ONLINE', 'LEAVE'] as const;
  room.reportEvents = events.map((type, i) => ({ id: String(i), type, studentId: '1', studentName: 'A', timestamp: 10000 * (i + 1) }));
  const rows = buildExitReportInBounds(room, 0, 40000);
  const person = rows.find(r => r.userId === '1');
  assert.equal(person?.totalAwayMs, 10000);
  assert.equal(person?.leaveCount, 1);
  const groups = attendanceGroups(room, new Map());
  assert.equal(groups.left.length, 1);
  assert.equal(groups.away.length, 1);
  room.reportEvents.push({ id: '4', type: 'JOIN', studentId: '1', studentName: 'A', timestamp: 45000 });
  assert.equal(attendanceGroups(room, new Map()).offline.length, 1);
  member.isOnline = member.visible = true;
  assert.equal(attendanceGroups(room, new Map()).active.length, 1);
});
