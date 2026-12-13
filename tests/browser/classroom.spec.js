import { test, expect } from '@playwright/test';
import { createClassroomServer, setPageVisibility } from './fixtures/classroom.js';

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
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill(name);
  await page.locator('[data-action="start-org-room-custom"]').click();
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
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill('12-A');
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect.poll(() => server.requests.filter(r => r.rpc === 'create_room').length).toBe(1);
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
  server.failJoin(true);
  release();
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
  await expect(page.locator('#topRoomPill')).not.toContainText('12-A');
  server.failJoin(false);
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect(page.locator('#topRoomPill')).toContainText('12-A');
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
    await expect(page.locator('#teacherDrawerOverlay')).toBeVisible();
    await openRoomDrawer(studentPage);
    await expect(studentPage.locator('#studentDrawerOverlay')).toBeVisible();
    await expect(studentPage.locator('#teacherDrawerOverlay')).toBeHidden();

    await page.locator('#inputBroadcastMsg').fill('Son beş dakika.');
    await page.locator('[data-action="send-broadcast-message"]').click();
    await expect(studentPage.locator('#studentDrawerOverlay')).toContainText('Son beş dakika.', { timeout: 10000 });

    await page.reload();
    await expect(page.locator('#welcomePortal')).toBeHidden();
    await expect(page.locator('#topRoomPill')).toBeVisible();
    await openRoomDrawer(page);
    await expect(page.locator('#teacherDrawerOverlay')).toBeVisible();
    expect([...server.rooms.values()][0].hostId).toBe(teacher.id);

    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-action="close-room-globally"]').click();
    await page.locator('[data-action="close-room-globally"]').click();
    await expect(studentPage.locator('#topRoomPill')).toContainText('Çevrim İçi', { timeout: 10000 });
    expect([...server.rooms.values()][0].closed).toBe(true);
  } finally {
    await studentContext.close();
  }
});

test('kur ve katıl çakışmaları ROOM_EXISTS durumunu yönetir ve listeden katılır', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const secondContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(secondContext, student, {
    organization: { id: 'org-e2e-1', name: 'Test Kurumu', invite_code: 'TEST1234', plan: 'institutional', plan_expires_at: null, role: 'owner', joined_at: '2026-11-01T00:00:00Z' },
  });
  const second = await secondContext.newPage();
  try {
    await createRoom(page, '12-A');
    await second.goto('/');
    await openOnlineModal(second);
    await second.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
    await second.locator('#orgRoomNameInput').fill('12-A');
    await second.locator('[data-action="start-org-room-custom"]').click();
    await expect(second.locator('#topRoomPill')).not.toContainText('12-A');
    await second.locator('[data-action="online-join-listed-room"]').filter({ hasText: '12-A' }).first().click();
    await expect(second.locator('#topRoomPill')).toHaveAttribute('data-role', 'participant');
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
  await second.locator('[data-action="online-join-listed-room"]').filter({ hasText: '12-A' }).first().click();
  await expect(second.locator('#onlineRoomError')).toContainText('başka bir sekmede');
  await expect(second.locator('#topRoomPill')).not.toHaveAttribute('data-role', 'host');
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-role', 'host');
});

test('kuruma sonradan eklenen açık oturumdaki öğrenci kurum sınıfına otomatik katılır', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const studentContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(studentContext, student, { organization: null });
  const studentPage = await studentContext.newPage();
  try {
    await createRoom(page, 'KURUM DERSİ');
    const roomId = [...server.rooms.keys()][0];
    await studentPage.goto('/');
    await expect(studentPage.locator('#topRoomPill')).toHaveAttribute('data-connection', 'idle');

    server.setActiveOrganizationRoom(roomId, [student.id]);
    await setPageVisibility(studentPage, true);

    await expect(studentPage.locator('#topRoomPill')).toHaveAttribute('data-role', 'participant');
    await expect(studentPage.locator('#topRoomPill')).toContainText('KURUM DERSİ');
  } finally {
    await studentContext.close();
  }
});

test('sınıf araçları dar panelde etiketli ikon olur ve QR üzerinde OKUT yazar', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page, '12-A');
  await openRoomDrawer(page);

  const management = page.locator('#teacherDrawerOverlay [data-action="open-online-from-drawer"]');
  const qrButton = page.locator('#teacherDrawerOverlay [data-action="open-room-qr"]');
  const tabs = page.locator('#teacherDrawerOverlay [role="tab"]');
  await expect(tabs).toHaveCount(4);
  await expect(tabs.nth(0)).toHaveAttribute('aria-label', 'Akış');
  await expect(tabs.nth(1)).toHaveAttribute('aria-label', 'Katılımcılar');
  await expect(tabs.nth(2)).toHaveAttribute('aria-label', 'Rapor');
  await expect(tabs.nth(3)).toHaveAttribute('aria-label', 'Oturum ayarları');
  await expect(tabs.first()).toHaveText('');
  await expect(management).toHaveAttribute('aria-label', 'Sınıf yönetimi');
  await expect(management).toHaveText('');
  await expect(qrButton).toHaveAttribute('aria-label', 'Sınıf QR Kodunu Göster');
  await expect(qrButton).toHaveText('');
  await qrButton.click();
  await expect(page.locator('.floating-qr-win svg text')).toHaveText('OKUT');
});

test('bağlantı hatası görünür ve bağlantı dönünce otomatik toparlanır', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page, '12-A');
  server.offline.add(teacher.id);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-connection', 'reconnecting');
  await openRoomDrawer(page);
  await expect(page.locator('#teacherDrawerOverlay [data-role="room-error"]')).not.toBeEmpty();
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
    await expect(page.locator(`[data-student-id="${student.id}"] .stat-correct`)).toHaveText('1 doğru');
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
    await expect(page.locator(`[data-student-id="${student.id}"] .stat-correct`)).toHaveText('1 doğru');
    await expect(page.locator(`[data-student-id="${student.id}"] .stat-incorrect`)).toHaveText('0 yanlış');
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
      { timeout: 10000 }).toBeGreaterThan(before);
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
    { timeout: 7000 }).toBeGreaterThanOrEqual(2);
  const updates = server.requests.filter(r => r.rpc === 'update_room_member');
  expect(updates[0].body.p_after_event).toBe('1');
  expect(updates[1].body.p_after_event).toBe('101');
  const rows = page.locator('#teacherExitLogsList [data-event-id]');
  await expect(rows).toHaveCount(100);
  await expect(rows.first()).toHaveAttribute('data-event-id', '121');
  await expect(rows.last()).toHaveAttribute('data-event-id', '22');
});
