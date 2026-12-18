import { test, expect } from '@playwright/test';
import { createClassroomServer } from './fixtures/classroom.js';

const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
const student = { id: '00000000-0000-4000-8000-000000000002', name: 'Öğrenci' };

async function openOnlineModal(page) {
  await page.locator('#topRoomPill').click();
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
}

async function createRoom(page, name = '12-A') {
  await page.goto('/');
  await openOnlineModal(page);
  await expect(page.locator('#onlineOrgSection details')).not.toHaveAttribute('open', '');
  await page.locator('#onlineOrgSection summary').click();
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill(name);
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect(page.locator('#onlineActiveRoomSlot')).toBeVisible();
  await page.locator('#btnOnlineClose').click();
  await expect(page.locator('#onlineRoomModal')).toBeHidden();
  await expect(page.locator('#topRoomPill')).toBeVisible();
  await expect(page.locator('#topRoomPill')).toContainText(name);
}

test('mobil kurum işlemleri, katılımcı sayacı ve yönetim', async ({ context, page }) => {
  await page.setViewportSize({ width: 340, height: 780 });
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page);
  const room = [...server.rooms.values()][0];
  room.members.set(student.id, {
    userId: student.id, name: 'Örnek Uzun Öğrenci Adı', joinedAt: Date.now(),
    lastSeenAt: Date.now(), answers: { 1: true, 2: false }, visible: true, online: true,
  });
  await page.route('**/rpc/reset_room_member_answers', route => {
    const body = route.request().postDataJSON();
    expect(body.p_room_id).toBe(room.id);
    expect(body.p_target_user_id).toBe(student.id);
    room.members.get(student.id).answers = {};
    return route.fulfill({ json: true });
  });
  await openOnlineModal(page);
  await page.locator('[data-tab="stats"]').click();
  const row = page.locator('#teacherStatsList .student-stat-row').first();
  await expect(row.locator('.stat-total')).toHaveText('2', { timeout: 9000 });
  await expect(row.locator('.stat-sky-badge')).toHaveCount(0);
  const name = await row.locator('.stat-name').boundingBox();
  const total = await row.locator('.stat-total').boundingBox();
  expect(Math.abs(name.y - total.y)).toBeLessThan(6);
  await row.locator('.stat-name').click();
  await expect(row).toHaveAttribute('open', '');
  await row.locator('.stat-more-btn').click();
  await expect(row.locator('[data-action="room-reset-member"]')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await row.locator('[data-action="room-reset-member"]').click();
  await expect(row.locator('.stat-total')).toHaveText('0');
  await expect(row).toHaveAttribute('open', '');
  await page.locator('[data-tab="settings"]').click();
  await expect(page.locator('#roomAllowanceWheel')).toBeVisible();
  expect(await page.locator('#roomTabContentSettings').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('öğretmen çıktısı isteğe bağlı cevap anahtarı içerir', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await page.goto('/');
  await page.locator('#btnMasterConsole').click();
  await page.locator('.home-shortcuts [data-action="bottom-nav-questions"]').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await page.evaluate(() => {
    window.print = () => {
      const key = document.querySelector('#printAnswers');
      document.body.dataset.keyCount = String(key?.querySelectorAll('span').length ?? 0);
    };
  });
  await page.locator('#btnMasterConsole').click();
  await page.locator('#consoleGroupTools summary').click();
  for (const checked of [true, false]) {
    if (!checked) await page.locator('#btnMasterConsole').click();
    await page.locator('[data-action="open-pdf-dialog"]').click();
    await page.locator('#printKey').setChecked(checked);
    await page.locator('[data-action="execute-pdf-print"]').click();
    const count = await page.locator('#bookletPagesContainer .booklet-question').count();
    await expect(page.locator('body')).toHaveAttribute('data-key-count', String(checked ? count : 0));
    await expect(page.locator('#printAnswers')).toHaveCount(0);
  }
});

test('geri dönen talebenin noktası yeşil, aşılmış limit kırmızı ve süreler ayrı kalır', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 820 });
  const server = createClassroomServer();
  await server.install(context, teacher);
  await createRoom(page);
  const room = [...server.rooms.values()][0];
  const now = Date.now();
  const min = 60_000;
  const member = { userId: student.id, name: student.name, joinedAt: now - 12 * min,
    lastSeenAt: now, answers: { 1: true }, visible: true, online: true };
  room.members.set(student.id, member);
  ['AWAY', 'RETURN', 'AWAY', 'RETURN'].forEach((type, i) => {
    room.events.push({ id: String(100 + i), userId: student.id, name: student.name,
      type, at: now - [10, 6, 4, 1][i] * min });
  });
  await openOnlineModal(page);
  await page.locator('[data-tab="stats"]').click();
  const row = page.locator('#teacherStatsList .student-stat-row').filter({ hasText: student.name });
  await expect(row).toHaveClass(/is-sev-critical/, { timeout: 12000 });
  await expect(row.locator('.presence-dot')).toHaveClass(/is-online/);
  await expect(row.locator('.stat-sky-badge')).toHaveCount(0);
  const name = await row.locator('.stat-name').boundingBox();
  const total = await row.locator('.stat-total').boundingBox();
  expect(Math.abs(name.y - total.y)).toBeLessThan(6);
  await row.locator('.stat-name').click();
  await expect(row.locator('li')).toHaveText(['Toplam 7 dk / 5 dk', '4 dk çıktı', '3 dk çıktı']);
  await row.locator('.stat-more-btn').click();
  await row.getByRole('button', { name: 'Son çıkışa izin ver' }).click();
  await expect(row).not.toHaveClass(/is-sev-critical/);
  await expect(row.locator('li')).toHaveText(['Toplam 4 dk / 5 dk', '4 dk çıktı', '3 dk izinli']);
  await row.locator('.stat-more-btn').click();
  await row.getByRole('button', { name: 'İzni geri al' }).click();
  await expect(row).toHaveClass(/is-sev-critical/);
  await row.locator('.stat-more-btn').click();
  page.once('dialog', dialog => dialog.accept());
  await row.getByRole('button', { name: 'Çıkışları sıfırla' }).click();
  await expect(row.locator('li')).toHaveText(['Uyarı yok']);
  await expect(row.locator('.stat-total')).toHaveText('1');
});

test('hızlı rövanşta öğretmen hem ilk yanlışı hem yeni doğruyu görür', async ({ browser, context, page }) => {
  const server = createClassroomServer();
  const other = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await server.install(context, teacher);
    await server.install(other, student);
    await createRoom(page);
    await openOnlineModal(page);
    await page.locator('[data-tab="stats"]').click();
    const learner = await other.newPage();
    await learner.goto('/');
    await openOnlineModal(learner);
    await learner.locator('[data-action="online-join-listed-room"]').first().click();
    await expect(learner.locator('#btnOnlineClose')).toBeHidden();
    const card = learner.locator('#bookletPagesContainer .booklet-question:not(.is-passive-question)').first();
    await expect(card).toBeVisible();
    await learner.locator('#btnMasterConsole').click();
    await expect(learner.locator('#consoleMenuPopup #btnStudentPulse')).toBeVisible();
    await learner.locator('#btnMasterConsole').click();
    const qid = await card.getAttribute('data-qid');
    const correct = await card.getAttribute('data-correct');
    const wrong = card.locator(`.optical-choice-row:not([data-letter="${correct}"])`).first();
    await wrong.click();
    await expect(card).toHaveAttribute('data-user-status', 'incorrect');
    await learner.locator('.bottom-nav-home').click();
    await learner.locator('.welcome-quick-btn[data-mode="rematch"]').click();
    const retry = learner.locator(`#bookletPagesContainer .booklet-question[data-qid="${qid}"]`);
    await learner.waitForTimeout(350);
    await retry.locator(`[data-letter="${correct}"].optical-choice-row`).click();
    await expect(retry).toHaveAttribute('data-user-status', 'correct');
    const row = page.locator(`#teacherStatsList [data-student-id="${student.id}"]`);
    await expect(row.locator('.stat-total')).toHaveText('2', { timeout: 18000 });
    await expect(row.locator('.stat-correct')).toHaveText('1');
    await expect(row.locator('.stat-incorrect')).toHaveText('1');
  } finally {
    await other.close();
  }
});

test('ortak raporda video ve hızlı seçim işaretleri aynı katılımcıda gösterilir', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  await page.route('**/rpc/read_room_monitor', route => {
    const [id] = route.request().postDataJSON().p_room_ids;
    return route.fulfill({ json: { [id]: { now: Date.now(), events: [], settings: {},
      members: { [student.id]: { joined: Date.now(), video: true, idle: 0, spam: true } } } } });
  });
  await createRoom(page);
  const room = [...server.rooms.values()][0];
  room.members.set(student.id, { userId: student.id, name: student.name, joinedAt: Date.now(),
    lastSeenAt: Date.now(), answers: {}, visible: true, online: true });
  await openOnlineModal(page);
  await page.locator('[data-tab="stats"]').click();
  const row = page.locator('#teacherStatsList .student-stat-row').filter({ hasText: student.name });
  await expect(row).toHaveClass(/is-sev-critical/, { timeout: 15000 });
  await expect(row.locator('[aria-label="YouTube"]')).toBeVisible();
  await page.locator('[data-group="spam"]').click();
  await row.locator('.stat-name').click();
  await expect(row).toContainText('Hızlı seçim engellendi');
});
