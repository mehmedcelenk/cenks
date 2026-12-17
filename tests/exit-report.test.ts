import assert from 'node:assert/strict';
import test from 'node:test';
import { getAllowanceMs, buildExitReportInBounds, formatDurationTr, renderExitReportHtml } from '../src/features/classroom/exit-report.ts';
import { computeAutoBreakIntervals } from '../src/features/classroom/lesson-schedule.ts';
import { renderLeaderboardHtml } from '../src/features/classroom/leaderboard-view.ts';
import { emptyRoomState } from '../src/features/classroom/room-model.ts';
import { formatVisibleRoomName } from '../src/shared/user-identity.ts';

test('buildExitReportInBounds paket sınırını aşan çıkışları ve hareketsizliği doğru hesaplar', () => {
  const t0 = 1_700_000_000_000;
  const hour = 60 * 60 * 1000;
  const state = emptyRoomState();
  state.studentStats = {
    s1: { id: 's1', name: 'IOS Dev (@devogrenciios)', stars: 0, correctCount: 0, incorrectCount: 0, joinedAt: t0, lastSeenAt: t0 + 90 * 60_000, isOnline: true, visible: true, answers: {} },
    s2: { id: 's2', name: 'Pasif Öğrenci (@pasif1)', stars: 0, correctCount: 0, incorrectCount: 0, joinedAt: t0, lastSeenAt: t0 + 40 * 60_000, isOnline: true, visible: true, idleMs: 8 * 60_000, answers: {} },
  };
  // 50. dakikada çıkıp 70. dakikada döndü (1. pakette 10 dk, 2. pakette 10 dk, tümünde 20 dk)
  state.feedItems = [
    { id: '1', type: 'AWAY', studentId: 's1', studentName: 'IOS Dev (@devogrenciios)', timestamp: t0 + 50 * 60_000 },
    { id: '2', type: 'RETURN', studentId: 's1', studentName: 'IOS Dev (@devogrenciios)', timestamp: t0 + 70 * 60_000 },
  ];

  const p1 = buildExitReportInBounds(state, t0, t0 + hour, 3 * 60_000, true);
  const iosP1 = p1.find(r => r.userId === 's1')!;
  assert.equal(iosP1.name, 'IOS Dev');
  assert.equal(iosP1.totalAwayMs, 10 * 60_000);
  assert.equal(iosP1.severity, 'critical');

  const all = buildExitReportInBounds(state, 0, Date.now(), 3 * 60_000, true);
  const iosAll = all.find(r => r.userId === 's1')!;
  assert.equal(iosAll.totalAwayMs, 20 * 60_000);

  const pasif = all.find(r => r.userId === 's2')!;
  assert.equal(pasif.flags.some(f => f.includes('etkileşim yok')), true);
  assert.equal(formatDurationTr(75000), '1 dk 15 sn');

  const html = renderExitReportHtml(state, t0 + 80 * 60_000, { allowanceMs: 15 * 60_000 });
  assert.match(html, /Oturum Özeti · Hak: 15 dk/);
  assert.doesNotMatch(html, /1\. Paket|data-report-range/);
});

test('liderlik tablosu 34/20/4 renkli biçimini ve yönetici/öğrenci isim gizliliğini uygular', () => {
  assert.equal(formatVisibleRoomName('Ahmet Yılmaz (@ahmet99)', true), 'Ahmet Yılmaz');
  assert.equal(formatVisibleRoomName('Ahmet Yılmaz (@ahmet99)', false), '@ahmet99');

  const students = [{
    id: 'u1', name: 'Ahmet Yılmaz (@ahmet99)', stars: 10,
    correctCount: 20, incorrectCount: 14, joinedAt: 1, lastSeenAt: 2,
    isOnline: true, visible: true, answers: {},
  }];
  const studentView = renderLeaderboardHtml(students, 'u2', false);
  assert.match(studentView, /@ahmet99/);
  assert.doesNotMatch(studentView, /Ahmet Yılmaz/);
  assert.match(studentView, />34<.*>20<.*>14</);

  const managerView = renderLeaderboardHtml(students, 'host', true);
  assert.match(managerView, /Ahmet Yılmaz/);
  assert.doesNotMatch(managerView, /@ahmet99/);
});

test('12 saatlik oturumda paketler, ölçeklenen tolerans, soru sayısı ve sorunsuz grup doğru çalışır', () => {
  const t0 = 1_700_000_000_000;
  const hour = 60 * 60 * 1000;
  const min = 60 * 1000;
  const now = t0 + 12 * hour;
  const state = emptyRoomState();
  state.studentStats = {
    u1: { id: 'u1', name: 'Ayşe Yılmaz (@ayse)', stars: 100, correctCount: 90, incorrectCount: 30, joinedAt: t0, lastSeenAt: now, isOnline: true, visible: true, answers: {} },
    u2: { id: 'u2', name: 'Mehmet Kaya (@mehmet)', stars: 20, correctCount: 15, incorrectCount: 5, joinedAt: t0, lastSeenAt: now, isOnline: true, visible: true, answers: {} },
  };
  // Bildirim akışı temizlenmiş olsa bile reportEvents raporu korur
  state.feedItems = [];
  state.reportEvents = [
    // Ayşe 12 saatte toplam 10 dk ara verdi (12*3=36 dk tolerans altında -> İyi)
    { id: '1', type: 'AWAY', studentId: 'u1', studentName: 'Ayşe Yılmaz (@ayse)', timestamp: t0 + 2 * hour },
    { id: '2', type: 'RETURN', studentId: 'u1', studentName: 'Ayşe Yılmaz (@ayse)', timestamp: t0 + 2 * hour + 10 * min },
    // Bağlantı kesintisi tek başına çıkış hakkını tüketmez.
    { id: '3', type: 'OFFLINE', studentId: 'u2', studentName: 'Mehmet Kaya (@mehmet)', timestamp: t0 + 3 * hour },
    { id: '4', type: 'ONLINE', studentId: 'u2', studentName: 'Mehmet Kaya (@mehmet)', timestamp: t0 + 4 * hour + 30 * min },
  ];

  const html = renderExitReportHtml(state, now, { allowanceMs: 36 * min });
  assert.match(html, /Oturum Özeti · Hak: 36 dk/);
  assert.doesNotMatch(html, /12\. Paket|data-report-range/);
  assert.match(html, /120 soru/);
  assert.match(html, /20 soru/);
  assert.match(html, /bağlantı yok/);
  assert.match(html, /🟢 2.*🟡 0.*🔴 0/);
});

test('teneffüs süresince talebenin dışarıda kalması süreden düşülmez', () => {
  const t0 = 1_700_000_000_000;
  const min = 60 * 1000;
  const now = t0 + 60 * min;
  const state = emptyRoomState();
  state.studentStats = {
    u1: { id: 'u1', name: 'Talebe (@t1)', stars: 10, correctCount: 5, incorrectCount: 0, joinedAt: t0, lastSeenAt: now, isOnline: true, visible: true, answers: {} },
  };
  // 10. dk - 25. dk arası 15 dk teneffüs; talebe 10. dk - 25. dk arası dışarıda
  state.reportEvents = [
    { id: '1', type: 'AWAY', studentId: 'u1', studentName: 'Talebe (@t1)', timestamp: t0 + 10 * min },
    { id: '2', type: 'RETURN', studentId: 'u1', studentName: 'Talebe (@t1)', timestamp: t0 + 25 * min },
  ];
  const breaks = [{ from: t0 + 10 * min, to: t0 + 25 * min }];
  const rows = buildExitReportInBounds(state, t0, now, 15 * min, true, breaks);
  assert.equal(rows[0].totalAwayMs, 0);
  assert.equal(rows[0].severity, 'good');
});

test('ders saatleri dışındaki çıkışlar otomatik teneffüs sayılır', () => {
  const base = new Date('2026-12-14T08:00:00').getTime();
  const min = 60_000;
  // Ders: 08:30 - 12:30. Öğrenci 08:05 - 08:25 arası (ders dışı) dışarıda.
  const autoBreaks = computeAutoBreakIntervals(base, base + 60 * min, [{ from: '08:30', to: '12:30' }]);
  const state = emptyRoomState();
  state.studentStats = {
    u1: { id: 'u1', name: 'Talebe (@t1)', stars: 0, correctCount: 1, incorrectCount: 0, joinedAt: base, lastSeenAt: base + 60 * min, isOnline: true, visible: true, answers: {} },
  };
  state.reportEvents = [
    { id: '1', type: 'AWAY', studentId: 'u1', studentName: 'Talebe (@t1)', timestamp: base + 5 * min },
    { id: '2', type: 'RETURN', studentId: 'u1', studentName: 'Talebe (@t1)', timestamp: base + 25 * min },
  ];
  const rows = buildExitReportInBounds(state, base, base + 60 * min, 5 * min, true, autoBreaks);
  assert.equal(rows[0].totalAwayMs, 0);
  assert.equal(rows[0].severity, 'good');
});

test('çakışan molalar bir kez düşülür, çıkış ve bağlantı ayrı gösterilir', () => {
  const state = emptyRoomState();
  const min = 60_000;
  const types = ['AWAY', 'AWAY', 'RETURN', 'OFFLINE', 'ONLINE'] as const;
  state.feedItems = types.map((type, i) => ({
    type, id: String(i), studentId: 'a', studentName: 'A', timestamp: [1, 2, 8, 9, 11][i] * min,
  }));
  const [row] = buildExitReportInBounds(state, 0, 12 * min, 5 * min, true, [
    { from: 3 * min, to: 5 * min }, { from: 2 * min, to: 4 * min },
  ]);
  assert.equal(row.totalAwayMs, 4 * min);
  assert.equal(row.exitCount, 1);
  assert.equal(row.severity, 'warn');
  assert.deepEqual(row.flags, ['4 dk çıktı', '2 dk bağlantı yok']);
});

test('geç katılım ve mola cevapsız süreye girmez, 15 dk uyarısı korunur', () => {
  const state = emptyRoomState();
  const now = Date.now();
  const min = 60_000;
  state.studentStats.a = { id: 'a', name: 'A', stars: 0, correctCount: 0, incorrectCount: 0,
    joinedAt: now - 16 * min, lastSeenAt: now, isOnline: true, visible: true, answers: {} };
  const report = (pause: number) => buildExitReportInBounds(state, now - 21 * min, now, 3 * min, true,
    [{ from: now - 5 * min, to: now - (5 - pause) * min }])[0];
  assert.equal(report(3).severity, 'warn');
  assert.equal(report(1).severity, 'critical');
  assert.deepEqual(report(1).flags, ['15 dk cevap kaydı yok']);
  state.studentStats.a.correctCount = 1;
  assert.equal(report(1).severity, 'good');
});

test('40 dakika çalışma, kısa çıkış, limit aşımı ve yeni ders', () => {
  const state = emptyRoomState();
  const now = Date.now();
  const min = 60_000;
  const start = now - 40 * min;
  state.studentStats.a = { id: 'a', name: 'A', stars: 0, correctCount: 1, incorrectCount: 0,
    joinedAt: start, lastSeenAt: now, isOnline: true, visible: true, answers: { 1: true } };
  const report = (from = start) => buildExitReportInBounds(state, from, now, 3 * min)[0];
  assert.equal(report().severity, 'good');
  const events = ['AWAY', 'RETURN', 'AWAY', 'RETURN'] as const;
  state.feedItems = events.map((type, i) => ({
    type, id: String(i), studentId: 'a', studentName: 'A', timestamp: start + [1000, 2500, min, 5 * min][i],
  }));
  assert.equal(report().severity, 'critical');
  assert.deepEqual(report().flags, ['4 dk çıktı']);
  assert.equal(report(start + 6 * min).severity, 'good');
});

test('hak aşılınca kırmızı olur, izin sadece seçilen çıkışı kapsar', () => {
  const state = emptyRoomState();
  const min = 60000;
  state.feedItems = ['a', 'b'].map(id => ({
    id, type: 'AWAY', studentId: id, studentName: id, timestamp: min,
  }));
  const report = (end: number, rules = {}, limit = 5) =>
    buildExitReportInBounds(state, 0, end, getAllowanceMs(limit), true, [], rules);
  assert.notEqual(report(6 * min)[0].severity, 'critical');
  assert.equal(report(6 * min + 1)[0].severity, 'critical');
  assert.equal(report(10 * min, {}, 0)[0].severity, 'good');
  const rules = { a: { allowed: [min] } };
  const rows = report(10 * min, rules);
  assert.equal(rows.find(r => r.userId === 'a')?.totalAwayMs, 0);
  assert.equal(rows.find(r => r.userId === 'b')?.severity, 'critical');
  const reset = report(10 * min, { a: { resetAt: 9 * min } });
  assert.equal(reset.find(r => r.userId === 'a')?.totalAwayMs, min);
  state.feedItems.push({ ...state.feedItems[0], id: '3', type: 'RETURN', timestamp: 11 * min },
    { ...state.feedItems[0], id: '4', timestamp: 12 * min });
  assert.equal(report(14 * min, rules).find(r => r.userId === 'a')?.totalAwayMs, 2 * min);
});
