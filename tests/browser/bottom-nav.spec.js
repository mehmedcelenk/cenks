import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';
import { createClassroomServer } from './fixtures/classroom.js';
import { StorageKeys } from '../../src/shared/storage-keys.ts';

async function openGuestBooklet(page) {
  await isolateRemoteData(page);
  await page.goto('/');
  await page.locator('[data-action="welcome-enter-guest"]').click();
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#unifiedDropdownMenu [data-action="open-subject-drawer"]').click();
  await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);
  await page.locator('.btn-close-drawer[data-action="close-subject-drawer"]').click();
}

async function openInstitutionalBooklet(page) {
  await isolateRemoteData(page);
  await page.route('**/rest/v1/rpc/get_my_organization', route => route.fulfill({
    json: {
      id: 'org-e2e-1',
      name: 'Test Kurumu',
      invite_code: 'TEST1234',
      plan: 'institutional',
      plan_expires_at: null,
      role: 'owner',
      joined_at: '2026-11-01T00:00:00Z',
    },
  }));
  await page.addInitScript(({ authKey }) => {
    if (!localStorage.getItem(authKey)) {
      localStorage.setItem(authKey, JSON.stringify({
        accessToken: 'e2e-token',
        refreshToken: 'e2e-refresh',
        expiresAt: Math.floor(Date.now() / 1000) + 86400,
        user: { id: 'e2e-user-1', username: 'hoca', displayName: 'Hoca' },
      }));
    }
  }, { authKey: StorageKeys.AUTH_SESSION });
  await page.goto('/');
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
}

async function expectNavFits(page) {
  const boxes = await page.locator('.bottom-navigation > :visible').evaluateAll(elements =>
    elements.map(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width };
    }),
  );
  const width = page.viewportSize().width;
  expect(boxes.every(box => box.left >= 0 && box.right <= width && box.width >= 32)).toBe(true);
  for (let index = 1; index < boxes.length; index++) {
    expect(boxes[index].left).toBeGreaterThanOrEqual(boxes[index - 1].right);
  }
}

test('alt çubuk dar ekranda mevcut ders, filtre ve menü akışlarını sunar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openGuestBooklet(page);

  const nav = page.locator('.bottom-navigation');
  await expect(nav.locator('[data-action="welcome-home"]')).toBeVisible();
  await expect(nav.locator('#unifiedDropdownMenu #btnBottomQuestions')).toHaveCount(1);
  await expect(page.locator('#topCenterBadge')).toBeHidden();
  await expect(nav.locator('#btnUnifiedTrigger')).toBeVisible();
  await expect(nav.locator('#topRoomPill')).toBeVisible();
  await expect(nav.locator('#topRoomPill')).toContainText('Çevrim İçi');
  await expect(nav.locator('#btnMasterConsole')).toBeVisible();
  await expect(page.locator('.top-center-badge-container #streakCountDisplay')).toBeVisible();
  await expectNavFits(page);

  await nav.locator('#btnUnifiedTrigger').click();
  await nav.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();

  await nav.locator('#btnUnifiedTrigger').click();
  await expect(page.locator('#unifiedDropdownMenu [data-action="open-subject-drawer"]')).toContainText('Ders:');
  await page.locator('#unifiedDropdownMenu [data-action="open-subject-drawer"]').click();
  await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);
  await page.locator('.btn-close-drawer[data-action="close-subject-drawer"]').click();

  const trigger = page.locator('#btnUnifiedTrigger');
  await trigger.click();
  await expect(page.locator('#unifiedDropdownMenu')).toHaveClass(/is-open/);
  await expect(page.locator('#studyModeChipsBar')).toBeHidden();
  await page.locator('#btnUnifiedRematch').click();
  await expect(trigger).toHaveAttribute('data-mode', 'rematch');
  await trigger.click();
  await expect(page.locator('#btnUnifiedRematch')).toHaveClass(/is-selected/);
  await page.locator('#btnUnifiedInstitution').click();
  await expect(trigger).toHaveAttribute('data-mode', 'rematch');
  await expect(page.locator('#institutionalUpgradeModal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#institutionalUpgradeModal')).toHaveCount(0);

  const menu = page.locator('#btnMasterConsole');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#consoleMenuPopup details').filter({ hasText: 'Araçlar' }).locator('summary').click();
  await expect(page.locator('[data-action="open-pdf-dialog"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await page.emulateMedia({ media: 'print' });
  await expect(nav).toBeHidden();
});

test('tahtadan ana sayfaya geçiş tahtayı kapatır', async ({ page }) => {
  await openInstitutionalBooklet(page);
  const trigger = page.locator('#btnUnifiedTrigger');
  await trigger.click();
  await page.locator('#btnUnifiedInstitution').click();
  await expect(trigger).toHaveAttribute('data-mode', 'institution');
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  const card = page.locator('#bookletPagesContainer .booklet-question').first();
  await card.locator('[data-action="toggle-question-features"]').click();
  await card.locator('[data-action="open-board-focus"]').click();
  await expect(page.locator('#boardSpaceOverlay')).toBeVisible();
  await page.locator('.bottom-navigation [data-action="welcome-home"]').click();
  await expect(page.locator('#welcomePortal')).toBeVisible();
  await expect(page.locator('#boardSpaceOverlay')).toBeHidden();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

async function openOnline(page) {
  await page.locator('#topRoomPill').click();
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
}

test('ana sayfa açık odayı korur ve oturum butonu alt çubukta görünür', async ({ context, page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
  const server = createClassroomServer();
  await server.install(context, teacher);
  await page.goto('/');
  await openOnline(page);
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill('12-A');
  await page.locator('[data-action="start-org-room-custom"]').click();
  const roomButton = page.locator('#topRoomPill');
  await expect(roomButton).toBeVisible();
  await expect(roomButton).toHaveAttribute('data-role', 'host');
  await expectNavFits(page);

  await page.locator('.bottom-navigation [data-action="welcome-home"]').click();
  await expect(page.locator('#welcomePortal')).toBeVisible();
  await expect(roomButton).toBeVisible();
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('#welcomePortal')).toBeHidden();
  await expect(roomButton).toHaveAttribute('data-role', 'host');
  expect(server.requests.filter(request => request.rpc === 'create_room')).toHaveLength(1);
  expect(server.requests.filter(request => request.rpc === 'leave_room')).toHaveLength(0);
  expect([...server.rooms.values()][0].members.get(teacher.id).left).toBe(false);

  await roomButton.click();
  await expect(page.locator('#teacherDrawerOverlay')).toBeVisible();
  await page.locator('[data-action="close-teacher-drawer"]').click();
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnUnifiedRoom').click();
  await expect(page.locator('#btnUnifiedTrigger')).toHaveAttribute('data-mode', 'room');
});

test('katılımcı alt çubuktan oturum paneline erişir ve odasına döndüğünde bağlantısı korunur', async ({ browser, context, page }) => {
  const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
  const student = { id: '00000000-0000-4000-8000-000000000002', name: 'Öğrenci' };
  const server = createClassroomServer();
  const studentContext = await browser.newContext();
  await server.install(context, teacher);
  await server.install(studentContext, student);
  const studentPage = await studentContext.newPage();
  try {
    await page.goto('/');
    await openOnline(page);
    await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
    await page.locator('#orgRoomNameInput').fill('12-A');
    await page.locator('[data-action="start-org-room-custom"]').click();
    await expect(page.locator('#topRoomPill')).toBeVisible();
    await expect(page.locator('#topRoomPill')).toContainText('12-A');

    await studentPage.goto('/');
    await openOnline(studentPage);
    await studentPage.locator('[data-action="online-join-listed-room"]').first().click();
    await expect(studentPage.locator('#onlineRoomModal')).toBeHidden();
    await expect(studentPage.locator('#topRoomPill')).toBeVisible();
    await expect(studentPage.locator('#topRoomPill')).toContainText('12-A');
    await expect(studentPage.locator('#topRoomPill')).toHaveAttribute('data-role', 'participant');

    await studentPage.locator('.bottom-navigation [data-action="welcome-home"]').click();
    await expect(studentPage.locator('#topRoomPill')).toBeVisible();
    await studentPage.locator('#btnUnifiedTrigger').click();
    await studentPage.locator('#btnBottomQuestions').click();
    await expect(studentPage.locator('#welcomePortal')).toBeHidden();
    expect(server.requests.filter(request => request.userId === student.id && request.rpc === 'leave_room')).toHaveLength(0);
    expect(server.requests.filter(request => request.userId === student.id && request.rpc === 'join_room')).toHaveLength(1);
    await studentPage.locator('#topRoomPill').click();
    await expect(studentPage.locator('#studentDrawerOverlay')).toBeVisible();
  } finally {
    await studentContext.close();
  }
});

test('başarısız oda girişinden sonra oturum düğmesi görünmez', async ({ context, page }) => {
  const server = createClassroomServer();
  await server.install(context, { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' });
  server.failJoin(true);
  await page.goto('/');
  await openOnline(page);
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill('12-A');
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect(page.locator('.room-toast-card').last()).toContainText('Sınıf başlatılamadı');
  await page.locator('#orgRoomNameInput').press('Escape');
  await expect(page.locator('#onlineRoomModal')).toBeHidden();
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await expect(page.locator('#topRoomPill')).toContainText('Çevrim İçi');
});

test('sonlandırılan bağlantının hatası gösterilir ve oturum düğmesi Çevrim İçi olur', async ({ context, page }) => {
  const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
  const server = createClassroomServer();
  await server.install(context, teacher);
  await page.goto('/');
  await openOnline(page);
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill('12-A');
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect(page.locator('#topRoomPill')).toContainText('12-A');

  const room = [...server.rooms.values()][0];
  room.members.get(teacher.id).connectionId = 'replaced-connection';
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#topRoomPill')).toContainText('Çevrim İçi', { timeout: 10000 });
  await expect(page.locator('.room-toast-card').filter({ hasText: 'Sınıf bağlantınız başka bir oturumla değiştirilmiş' })).toBeVisible();
});
