import { test, expect } from '@playwright/test';
import { createClassroomServer, setPageVisibility, submitRoomName } from './fixtures/classroom.js';

const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
const student = { id: '00000000-0000-4000-8000-000000000002', name: 'Öğrenci' };

async function openOnlineModal(page) {
  await page.locator('#topRoomPill').click();
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
}

async function openRoomDrawer(page) {
  await page.locator('#topRoomPill').click();
}

async function createRoom(page, name = '12-A') {
  await page.goto('/');
  await openOnlineModal(page);
  await submitRoomName(page, name);
  await expect(page.locator('#onlineActiveRoomSlot')).toBeVisible();
  await page.locator('#btnOnlineClose').click();
  await expect(page.locator('#onlineRoomModal')).toBeHidden();
  await expect(page.locator('#topRoomPill')).toBeVisible();
  await expect(page.locator('#topRoomPill')).toContainText(name);
}

async function joinRoomFromList(page, name = '12-A') {
  await page.goto('/');
  await openOnlineModal(page);
  const row = page.locator('[data-action="online-join-listed-room"]').filter({ hasText: name }).first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('#onlineRoomModal')).toBeHidden();
  await expect(page.locator('#welcomePortal')).toBeHidden();
  await expect(page.locator('#topRoomPill')).toBeVisible();
  await expect(page.locator('#topRoomPill')).toContainText(name);
}

test('kur/katıl sunucu yanıtını bekler; hata halinde giriş ekranı açık kalır', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  const release = server.holdJoin();
  await page.goto('/');
  await openOnlineModal(page);
  await submitRoomName(page, '12-A');
  await expect.poll(() => server.requests.filter(r => r.rpc === 'create_room').length).toBe(1);
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
  server.failJoin(true);
  release();
  await expect(page.locator('.room-toast-title')).toHaveText('Sınıf başlatılamadı');
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
  await expect(page.locator('#topRoomPill')).toContainText('Sınıf');
  server.failJoin(false);
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect(page.locator('#onlineActiveRoomSlot')).toBeVisible();
  await page.locator('#btnOnlineClose').click();
  await expect(page.locator('#onlineRoomModal')).toBeHidden();
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-role', 'host');
});

test('iki hesap açık oda listesinden ayrılmış rollerle katılır; duyuru ve yenileme rolü korur', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const studentContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(studentContext, student);
  const studentPage = await studentContext.newPage();
  try {
    await createRoom(page, '12-A');
    await joinRoomFromList(studentPage, '12-A');
    expect(server.rooms.size).toBe(1);
    expect([...server.rooms.values()][0].hostId).toBe(teacher.id);
    await expect(page.locator('#topRoomPill')).toHaveAttribute('data-role', 'host');
    await expect(studentPage.locator('#topRoomPill')).toHaveAttribute('data-role', 'participant');

    await openRoomDrawer(page);
    await expect(page.locator('#onlineTeacherPanel')).toBeVisible();
    await openRoomDrawer(studentPage);
    await expect(studentPage.locator('#onlineStudentPanel')).toBeVisible();
    await expect(studentPage.locator('#onlineTeacherPanel')).toBeHidden();

    await page.locator('[data-tab="settings"]').click();
    await page.locator('#inputBroadcastMsg').fill('Son beş dakika.');
    await page.locator('[data-action="send-broadcast-message"]').click();
    await expect(studentPage.locator('[data-role="room-announcement"]')).toContainText('Son beş dakika.', { timeout: 10000 });

    await page.reload();
    await expect(page.locator('#welcomePortal')).toBeHidden();
    await expect(page.locator('#topRoomPill')).toBeVisible();
    await openRoomDrawer(page);
    await expect(page.locator('#onlineTeacherPanel')).toBeVisible();
    expect([...server.rooms.values()][0].hostId).toBe(teacher.id);

    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="close-room-globally"]').click();
    await page.locator('[data-action="close-room-globally"]').click();
    await expect(studentPage.locator('#topRoomPill')).toContainText('Sınıf', { timeout: 10000 });
    expect([...server.rooms.values()][0].closed).toBe(true);
  } finally {
    await studentContext.close();
  }
});

test('kur ve katıl çakışmaları ROOM_EXISTS ve ROOM_NOT_FOUND hatalarını gösterir', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const secondContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(secondContext, student, { organization: {
    id: 'org-e2e-1', name: 'Test Kurumu', invite_code: 'TEST1234', plan: 'institutional',
    role: 'teacher', plan_expires_at: null, joined_at: '2026-11-01T00:00:00Z',
  } });
  const second = await secondContext.newPage();
  try {
    await createRoom(page, '12-A');
    await second.goto('/');
    await openOnlineModal(second);
    const row = second.locator('[data-action="online-join-listed-room"]').filter({ hasText: '12-A' });
    await expect(row).toBeVisible();
    await submitRoomName(second, '12-A');
    await expect(second.locator('.room-toast-msg')).toContainText('zaten var');
    // Liste görüntülendikten sonra oda sunucudan kaldırılmış olabilir.
    const [id, room] = [...server.rooms.entries()][0];
    server.rooms.delete(id);
    await row.click();
    await expect(second.locator('#onlineRoomError')).toContainText('bulunamadı');
    server.rooms.set(id, room);
    if (await second.locator('#onlineRoomModal').isHidden()) await openOnlineModal(second);
    else await second.locator('#btnOnlineRefresh').click();
    await row.click();
    await expect(second.locator('#topRoomPill')).toContainText('12-A');
    await expect.poll(() => room.members.has(student.id)).toBe(true);
  } finally {
    await secondContext.close();
  }
});

test('ikinci sekme mevcut sınıf bağlantısını sessizce devralamaz', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page, '12-A');
  const second = await context.newPage();
  await second.goto('/');
  await openOnlineModal(second);
  await second.locator('[data-action="online-join-listed-room"]').filter({ hasText: '12-A' }).click();
  await expect(second.locator('#onlineRoomError')).toContainText('başka bir sekmede');
  await expect(second.locator('#topRoomPill')).not.toHaveAttribute('data-role', 'host');
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-role', 'host');
});

test('bağlantı hatası görünür ve bağlantı dönünce otomatik toparlanır', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page, '12-A');
  server.offline.add(teacher.id);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-connection', 'reconnecting');
  await openRoomDrawer(page);
  await expect(page.locator('#onlineActiveRoomSlot [data-role="room-error"]')).not.toBeEmpty();
  server.offline.delete(teacher.id);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-connection', 'connected');
});

test('öğrencinin onaylı cevabı değişmez ve öğretmen özeti bir kez sayar', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const studentContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(studentContext, student);
  const studentPage = await studentContext.newPage();
  try {
    await createRoom(page, '12-A');
    await joinRoomFromList(studentPage, '12-A');
    const room = [...server.rooms.values()][0];
    const card = studentPage.locator('#bookletPagesContainer .booklet-question:not(.is-passive-question)').first();
    const qid = await card.getAttribute('data-qid');
    const correct = await card.getAttribute('data-correct');
    const choice = card.locator(`.optical-choice-row[data-letter="${correct}"]`);
    await studentPage.waitForTimeout(1150);
    await choice.click();
    await studentPage.waitForTimeout(400);
    await choice.click();
    await expect.poll(() => room.members.get(student.id).answers[qid]).toBe(true);
    await openRoomDrawer(page);
    await page.locator('[data-tab="stats"]').click();
    await expect(page.locator(`[data-student-id="${student.id}"] .stat-correct`)).toHaveText('1');
    const filters = page.locator('#attendanceFilters');
    await expect(filters.locator('[data-group="active"]')).toContainText('Aktif · 1');
    await filters.locator('[data-group="offline"]').click();
    await expect(page.locator('#teacherStatsList [data-student-id]')).toHaveCount(0);
    await filters.locator('[data-group="all"]').click();
    await studentPage.waitForTimeout(400);
    await choice.click();
    await studentPage.waitForTimeout(400);
    const other = card.locator(`.optical-choice-row:not([data-letter="${correct}"])`).first();
    await other.click();
    await studentPage.waitForTimeout(400);
    await other.click();
    await expect(card).toHaveAttribute('data-user-mark', correct);
    await expect(card).toHaveAttribute('data-user-status', 'correct');
    expect(room.members.get(student.id).answers[qid]).toBe(true);
    await expect(page.locator(`[data-student-id="${student.id}"] .stat-correct`)).toHaveText('1');
    await expect(page.locator(`[data-student-id="${student.id}"] .stat-incorrect`)).toHaveText('0');
  } finally {
    await studentContext.close();
  }
});

test('öğretmen odağı, öğrencinin ders havuzunda olmayan soruyu Tuvalde açar', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const studentContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(studentContext, student);
  const studentPage = await studentContext.newPage();
  const questionId = 987654321;
  const question = {
    id: questionId, subject: 'MAT', ders: 'MATEMATİK – 1', soru: 'Sınıfta yansıtılan matematik sorusu?',
    secenekler: { A: 'Bir', B: 'İki', C: 'Üç', D: 'Dört' }, dogru_cevap: 'C',
  };
  try {
    await studentContext.route('**/rest/v1/questions**', route => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('id') === `eq.${questionId}`) return route.fulfill({ json: [question] });
      return route.fallback();
    });
    await createRoom(page, '12-A');
    await joinRoomFromList(studentPage, '12-A');
    const room = [...server.rooms.values()][0];
    expect(room).toBeDefined();
    const cards = studentPage.locator('#bookletPagesContainer .booklet-question');
    await expect(cards.first()).toBeAttached();
    const bookletIds = () => cards.evaluateAll(items => items.map(item => item.dataset.qid));
    const originalIds = await bookletIds();
    expect(originalIds).not.toContain(String(questionId));

    server.focusQuestion(room.id, questionId);

    const boardQuestion = studentPage.locator(`#boardQuestionStage .booklet-question[data-qid="${questionId}"]`);
    await expect(studentPage.locator('#boardSpaceOverlay')).toBeVisible({ timeout: 22000 });
    await expect(boardQuestion).toContainText(question.soru);
    await expect(studentPage.locator(`.booklet-question[data-qid="${questionId}"]`)).toHaveCount(1);
    expect(await bookletIds()).toEqual(originalIds);
  } finally {
    await studentContext.close();
  }
});

test('arka plandaki heartbeat dönüş sayılmaz; görünürlük yalnız bir geçiş üretir', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const studentContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(studentContext, student);
  const studentPage = await studentContext.newPage();
  try {
    await createRoom(page, '12-A');
    await joinRoomFromList(studentPage, '12-A');
    const room = [...server.rooms.values()][0];
    await setPageVisibility(studentPage, false);
    await expect.poll(() => room.members.get(student.id).visible).toBe(false);
    const before = server.requests.filter(r => r.userId === student.id && r.rpc === 'update_room_member').length;
    await expect.poll(() => server.requests.filter(r => r.userId === student.id && r.rpc === 'update_room_member').length,
      { timeout: 20000 }).toBeGreaterThan(before);
    expect(room.events.filter(e => e.userId === student.id && e.type === 'RETURN')).toHaveLength(0);
    expect(room.events.filter(e => e.userId === student.id && e.type === 'AWAY')).toHaveLength(1);

    await setPageVisibility(studentPage, true);
    await expect.poll(() => room.events.filter(e => e.userId === student.id && e.type === 'RETURN').length).toBe(1);
    await setPageVisibility(studentPage, true);
    await expect.poll(() => room.members.get(student.id).visible).toBe(true);
    expect(room.events.filter(e => e.userId === student.id && e.type === 'RETURN')).toHaveLength(1);
  } finally {
    await studentContext.close();
  }
});

test('öğretmen yüzden fazla yeni olayı otomatik sayfalayıp son yüzünü listeler', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page, '12-A');
  const room = [...server.rooms.values()][0];
  for (let i = 2; i <= 121; i++) {
    room.events.push({ id: String(i), type: 'AWAY', userId: `student-${i}`, name: `Öğrenci ${i}`, at: Date.now() });
  }
  await openRoomDrawer(page);
  await expect.poll(() => server.requests.filter(r => r.rpc === 'update_room_member').length,
    { timeout: 12000 }).toBeGreaterThanOrEqual(2);
  const updates = server.requests.filter(r => r.rpc === 'update_room_member');
  expect(updates[0].body.p_after_event).toBe('1');
  expect(updates[1].body.p_after_event).toBe('101');
  const rows = page.locator('#teacherExitLogsList [data-event-id]');
  await expect(rows).toHaveCount(100);
  await expect(rows.first()).toHaveAttribute('data-event-id', '121');
  await expect(rows.last()).toHaveAttribute('data-event-id', '22');
});
