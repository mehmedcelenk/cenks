import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomService } from '../src/features/classroom/room-service.ts';
import { loadPendingAnswers, loadRoomSession } from '../src/features/classroom/session-store.ts';
import { saveActiveSession } from '../src/features/welcome/cloud-sync.ts';
import { withClassroom } from './fixtures/classroom.ts';

test('oda rolü yalnız sunucu yanıtından gelir; cevap tekrarları ve silme idempotenttir', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    assert.equal(service.isHost(), false);
    assert.equal(service.getPeerId(), f.auth.user.id);
    assert.equal(f.requests[0].name, 'join_room');
    assert.equal(f.requests[0].args.isHost, undefined);
    service.logStudentAnswer(101, false);
    service.logStudentAnswer(101, false);
    await service.refresh();
    assert.equal(service.getState().studentStats[f.auth.user.id].incorrectCount, 1);
    service.revokeStudentAnswer(101);
    await service.refresh();
    assert.equal(service.getState().studentStats[f.auth.user.id].incorrectCount, 0);
    assert.deepEqual(f.snapshot.members[0].answers, {});
  } finally { service.disconnect(); }
}));

test('oda kurma create_room RPC kullanır ve açık odalar listelenebilir', () => withClassroom(async f => {
  const service = new RoomService(false);
  f.snapshot.hostId = f.auth.user.id;
  try {
    const openRooms = await service.listOpenRooms();
    assert.equal(openRooms.length, 1);
    assert.equal(openRooms[0].roomName, '12-A');
    await service.createRoom('12-A');
    assert.equal(f.requests.at(-1)?.name, 'create_room');
    assert.equal(service.isHost(), true);
  } finally { service.disconnect(); }
}));

test('offline cevaplar oda ve hesaba bağlı saklanır, yeniden bağlanınca gönderilir', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    f.offline = true;
    service.logStudentAnswer(9, true);
    await service.refresh();
    assert.equal(service.getState().connection, 'reconnecting');
    assert.equal(loadPendingAnswers(f.auth.user.id, f.snapshot.roomId)['9'].value, true);
    assert.deepEqual(loadPendingAnswers('another-user', f.snapshot.roomId), {});
    assert.deepEqual(loadPendingAnswers(f.auth.user.id, 'another-room'), {});
    f.offline = false;
    await service.refresh();
    assert.equal(service.getState().studentStats[f.auth.user.id].correctCount, 1);
    assert.deepEqual(loadPendingAnswers(f.auth.user.id, f.snapshot.roomId), {});
  } finally { service.disconnect(); }
}));

test('HTTP isteği sırasında gelen yeni cevap değişikliği eski onayla silinmez', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    service.logStudentAnswer(9, true);
    let release!: () => void;
    f.holdUpdate = new Promise<void>(resolve => { release = resolve; });
    const updating = service.refresh();
    await new Promise(resolve => setImmediate(resolve));
    service.revokeStudentAnswer(9);
    release();
    await updating;
    assert.equal(loadPendingAnswers(f.auth.user.id, f.snapshot.roomId)['9'].value, null);
    await service.refresh();
    assert.deepEqual(f.snapshot.members[0].answers, {});
  } finally { service.disconnect(); }
}));

test('yenileme resume_room ile sunucudan aynı oda/bağlantıyı doğrular, eski kayda host yetkisi vermez', () => withClassroom(async f => {
  const service = new RoomService(false);
  const restored = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    const saved = loadRoomSession(f.auth.user.id)!;
    assert.equal(await restored.restoreSessionIfActive(), true);
    const resume = f.requests.filter(r => r.name === 'resume_room').at(-1)!;
    assert.equal(resume.args.p_room_id, f.snapshot.roomId);
    assert.equal(resume.args.p_connection_id, saved.connectionId);
    assert.equal(restored.isHost(), false);
    assert.equal(loadRoomSession('other'), null);
  } finally { service.disconnect(); restored.disconnect(); }
}));

test('arka plandaki heartbeat görünürlüğü true yapmaz; istekler üst üste binmez', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    service.setVisibility(false);
    await service.refresh();
    await Promise.all([service.refresh(), service.refresh(), service.refresh()]);
    const updates = f.requests.filter(r => r.name === 'update_room_member');
    assert.equal(updates.length, 2);
    assert.ok(updates.every(r => r.args.p_visible === false));
    assert.equal(service.getState().studentStats[f.auth.user.id].visible, false);
  } finally { service.disconnect(); }
}));

test('yüzden fazla yeni olayda öğretmen sayfaları sırayla alır ve son 100 kayıt korunur', () => withClassroom(async f => {
  const service = new RoomService(false);
  f.snapshot.hostId = f.auth.user.id;
  try {
    await service.createRoom('12-A');
    f.snapshot.events = Array.from({ length: 120 }, (_, i) => ({ id: String(i + 1),
      type: 'AWAY' as const, userId: `student-${i}`, name: 'Öğrenci', at: (i + 1) * 60_000 }));
    await service.refresh();
    assert.equal(service.getState().feedItems.length, 100);
    await service.refresh();
    const updates = f.requests.filter(r => r.name === 'update_room_member');
    assert.equal(updates[0].args.p_after_event, '0');
    assert.equal(updates[1].args.p_after_event, '100');
    assert.equal(service.getState().feedItems.length, 100);
    assert.equal(service.getState().feedItems[0].id, '21');
    assert.equal(service.getState().feedItems.at(-1)?.id, '120');
    await service.refresh();
    assert.equal(service.getState().feedItems.length, 100);
  } finally { service.disconnect(); }
}));

test('çıkıştan sonra gelen eski yanıt odayı geri açmaz', () => withClassroom(async f => {
  const service = new RoomService(false);
  await service.joinRoom({ name: '12-A' });
  let release!: () => void;
  f.holdUpdate = new Promise<void>(resolve => { release = resolve; });
  const updating = service.refresh();
  await new Promise(resolve => setImmediate(resolve));
  service.disconnect();
  release();
  await updating;
  assert.equal(service.getState().roomId, null);
}));

test('giriş sırasında hesap değişirse gecikmiş sunucu yanıtı başarılı sayılmaz', () => withClassroom(async f => {
  const service = new RoomService(false);
  let release!: () => void;
  f.holdJoin = new Promise<void>(resolve => { release = resolve; });
  const joining = service.joinRoom({ name: '12-A' });
  await new Promise(resolve => setImmediate(resolve));
  service.disconnect();
  release();
  await assert.rejects(joining, /iptal edildi/);
  assert.equal(service.getState().roomId, null);
}));

test('hesap değişince eski hesaba ait oda otomatik yüklenmez', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    saveActiveSession({ ...f.auth, user: { id: 'other' } });
    const other = new RoomService(false);
    assert.equal(await other.restoreSessionIfActive(), false);
    other.disconnect();
  } finally { service.disconnect(); }
}));

test('cihaz depolaması başarısız ve bağlantı yoksa gönderilmemiş cevaplarla çıkış reddedilir', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: original.getItem.bind(original), removeItem: original.removeItem.bind(original),
      setItem: () => { throw new Error('full'); },
    } });
    f.offline = true;
    service.logStudentAnswer(1, true);
    await assert.rejects(service.leaveRoom(), /kaydedilemedi/);
    assert.equal(service.getState().roomId, f.snapshot.roomId);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original });
  } finally { service.disconnect(); }
}));

test('rövanş önceki yanlışları korur, tekrar gönderim sayıyı artırmaz', () => withClassroom(async f => {
  const service = new RoomService(false);
  try {
    await service.joinRoom({ name: '12-A' });
    service.logStudentAnswer(101, false);
    service.logStudentAnswer(101, false, true);
    await service.refresh();
    service.logStudentAnswer(101, true, true);
    await service.refresh();
    await service.refresh();
    const student = service.getState().studentStats[f.auth.user.id];
    assert.equal(student.answers[101], true);
    assert.equal(student.incorrectCount, 2);
    assert.equal(student.correctCount, 1);
  } finally { service.disconnect(); }
}));

test('normal oda yoklamaları 15 saniyelik kopma eşiğine yaklaşmaz', async () => {
  const { roomPollDelay } = await import('../src/features/classroom/room-model.ts');
  for (const host of [true, false]) {
    assert.ok(roomPollDelay(host, 0, 0.999999) <= 10_000);
    assert.ok(roomPollDelay(host, 1, 0) > roomPollDelay(host, 0, 0));
  }
});

test('yalnızca LEAVE sınıftan ayrılma olarak gösterilir', async () => {
  const { ROOM_EVENT_META } = await import('../src/features/classroom/feed-meta.ts');
  assert.deepEqual(Object.keys(ROOM_EVENT_META).filter(key =>
    ROOM_EVENT_META[key as keyof typeof ROOM_EVENT_META].text === 'ayrıldı'), ['LEAVE']);
  assert.notEqual(ROOM_EVENT_META.ONLINE.text, ROOM_EVENT_META.RETURN.text);
});

test('kısa bağlantı kesintisi gerçek sınıf çıkışını gizlemez', () => withClassroom(async f => {
  const service = new RoomService(false);
  f.snapshot.hostId = f.auth.user.id;
  try {
    await service.createRoom('12-A');
    const events = ['OFFLINE', 'ONLINE', 'LEAVE'] as const;
    f.snapshot.events = events.map((type, i) => ({
      id: String(i + 1), type, userId: 'student', name: 'Öğrenci', at: 60000 + 1000 * i,
    }));
    await service.refresh();
    assert.deepEqual(service.getState().feedItems.map(item => item.type), events);
  } finally { service.disconnect(); }
}));

test('sınıf akışında olay ikonları HTML içine eklenmez', async () => {
  const { renderFeedRowHtml } = await import('../src/features/classroom/feed-meta.ts');
  const html = renderFeedRowHtml({ type: 'STREAK', name: 'Ayşe', timestamp: 0, streak: 8 });
  assert.doesNotMatch(html, /aria-hidden=\\"true\\">/);
  assert.match(html, /8&#039;li seri/);
});

test('ortak rapor cihazın yerel hareketsizliğini geçersiz kılar ve hızlı seçimi açıklar', async () => {
  const { sharedReport } = await import('../src/features/classroom/room-monitor.ts');
  const { emptyRoomState } = await import('../src/features/classroom/room-model.ts');
  const state = emptyRoomState();
  state.studentStats.a = { id: 'a', name: 'Ada', stars: 0, correctCount: 1, incorrectCount: 0,
    joinedAt: 1, lastSeenAt: 1, isOnline: true, visible: true, idleMs: 3600000, answers: {} };
  const member = { idle: 0, joined: 1, spam: false, video: true };
  const snapshot = { now: 4000000, members: { a: member }, settings: {}, events: [] };
  assert.equal(sharedReport(state, snapshot)?.[0].severity, 'good');
  member.spam = true;
  const row = sharedReport(state, snapshot)?.[0];
  assert.equal(row?.severity, 'critical');
  assert.equal(row?.video, true);
  assert.match(row?.flags[0] ?? '', /Hızlı seçim/);
});
