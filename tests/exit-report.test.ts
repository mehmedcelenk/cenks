import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExitReportInBounds, formatDurationTr, renderExitReportHtml } from '../src/features/classroom/exit-report.ts';
import { computeAutoBreakIntervals } from '../src/features/classroom/lesson-schedule.ts';
import { renderLeaderboardHtml } from '../src/features/classroom/leaderboard-view.ts';
import { emptyRoomState } from '../src/features/classroom/room-model.ts';
import { formatVisibleRoomName } from '../src/shared/user-identity.ts';

test('buildExitReportInBounds paket sınırını aşan çıkışları hesaplar, hareketsizlik rengi değiştirmez', () => {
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
  assert.equal(pasif.severity, 'good');
  assert.ok(pasif.flags.includes('Hiç soru çözmedi.'));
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
    // Mehmet 12 saatte toplam 90 dk yoktu (36*2=72 dk üstü -> Çok sıkıntılı)
    { id: '3', type: 'OFFLINE', studentId: 'u2', studentName: 'Mehmet Kaya (@mehmet)', timestamp: t0 + 3 * hour },
    { id: '4', type: 'ONLINE', studentId: 'u2', studentName: 'Mehmet Kaya (@mehmet)', timestamp: t0 + 4 * hour + 30 * min },
  ];

  const html = renderExitReportHtml(state, now, { allowanceMs: 36 * min });
  assert.match(html, /Oturum Özeti · Hak: 36 dk/);
  assert.doesNotMatch(html, /12\. Paket|data-report-range/);
  assert.match(html, /120 soru/);
  assert.match(html, /20 soru/);
  assert.match(html, /Sorunsuz talebeler \(1\)/);
  assert.match(html, /🟢 1.*🟡 0.*🔴 1/);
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

test('3, 5 ve 10 dk hakta birikmiş süre yalnızca sınırı geçince kırmızı olur', () => {
  const t = Date.now() - 3600_000;
  const state = emptyRoomState();
  state.studentStats.s = { id: 's', name: 'Talebe', joinedAt: t, lastSeenAt: t, isOnline: true,
    visible: true, answers: {}, stars: 0, correctCount: 0, incorrectCount: 0 };
  for (const min of [3, 5, 10]) {
    const limit = min * 60000;
    const check = (duration: number, allowance = limit) => {
      state.reportEvents = [0, 60000, 120000, duration + 60000].map((at, i) => ({
        id: String(i), type: i % 2 ? 'RETURN' : 'AWAY', studentId: 's', studentName: 'Talebe', timestamp: t + at,
      }));
      return buildExitReportInBounds(state, t, Date.now(), allowance)[0];
    };
    assert.equal(check(limit * .75).severity, 'good');
    assert.equal(check(limit).severity, 'warn');
    const over = check(limit + 1000);
    assert.equal(over.totalAwayMs, limit + 1000);
    assert.equal(over.severity, 'critical');
    assert.ok(over.flags.includes('Hiç soru çözmedi.'));
    assert.equal(check(limit + 1000, Infinity).severity, 'good');
  }
});

test('arka planda internetin dönmesi süreyi durdurmaz, çakışan teneffüsler bir kez düşer', () => {
  const state = emptyRoomState();
  const t = 1700000000000;
  state.reportEvents = (['AWAY', 'OFFLINE', 'ONLINE', 'RETURN'] as const).map((type, i) => ({
    type, id: String(i), studentId: 's', studentName: 'Talebe', timestamp: t + [0,15000,30000,90000][i],
  }));
  const row = buildExitReportInBounds(state, t, t+120000)[0];
  assert.equal(row.exitCount, 1);
  assert.equal(row.totalAwayMs, 90000);
  const breaks = [{ from: t, to: t+30000 }, { from: t+10000, to: t+40000 }];
  assert.equal(buildExitReportInBounds(state, t, t+120000, 60000, true, breaks)[0].totalAwayMs, 50000);
  assert.equal(buildExitReportInBounds(state, t+70000, t+120000)[0].totalAwayMs, 20000);
});
