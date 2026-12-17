import { test, expect } from '@playwright/test';
import { StorageKeys } from '../../src/shared/storage-keys.ts';
import { isolateRemoteData } from './fixtures/network.js';

test.beforeEach(async ({ page }) => {
  await isolateRemoteData(page);
});

for (const width of [320, 1280]) {
  test(`Tüm Sorular ana ekrandan tek dokunuşla açılır • ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('#btnGuestContinue').click();
    const shortcuts = page.getByRole('navigation', { name: 'Hızlı erişim' });
    const questions = shortcuts.getByRole('button', { name: 'Tüm Sorular', exact: true });
    await expect(questions).toBeVisible();
    await expect(page.locator('#consoleMenuPopup [data-action="bottom-nav-questions"]')).toHaveCount(0);
    expect(await shortcuts.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await questions.click();
    await expect(page.locator('#bookletPagesContainer .booklet-question').first()).toBeVisible();
    await expect(page.locator('#consoleMenuPopup')).toBeHidden();
    await page.locator('[data-action="welcome-home"]').click();
    await expect(questions).toBeVisible();
  });
}

test('Sınıf başlatılamasa da bireysel kitapçık açılır', async ({ page }) => {
  await page.addInitScript(() => {
    const listen = document.addEventListener.bind(document);
    document.addEventListener = (type, ...args) => {
      if (type === 'freeze') throw new Error('Sınıf izleyicisi test hatası');
      return listen(type, ...args);
    };
  });
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#btnGuestContinue').click();
  await page.locator('.home-shortcuts [data-action="bottom-nav-questions"]').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  expect(errors.some(text => text.includes('Sınıf izleyicisi test hatası'))).toBe(true);
});
test('Kurum hesabında Tüm Sorular Rövanş’ın solunda ve AYAR dışında', async ({ page }) => {
  await page.setViewportSize({ width: 372, height: 938 });
  await page.route('**/rest/v1/rpc/get_my_organization', route => route.fulfill({ json: {
    id: 'org-e2e-1', name: 'Test Kurumu', invite_code: 'TEST1234', plan: 'institutional',
    role: 'owner', plan_expires_at: null, joined_at: '2026-11-01T00:00:00Z',
  } }));
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    accessToken: 'test', refreshToken: 'test', expiresAt: Math.floor(Date.now()/1000) + 3600,
    user: { id: 'e2e-user-1', username: 'test', displayName: 'Test' },
  })), StorageKeys.AUTH_SESSION);
  const stats = page.waitForResponse('**/rest/v1/rpc/get_institution_question_stats');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await stats;
  await expect(page.locator('#welcomeArenaReport')).toBeEmpty();
  await expect(page.locator('#welcomeArenaReport')).toBeHidden();
  const shortcuts = page.locator('.home-shortcuts button');
  await expect(shortcuts).toHaveText(['Tüm Sorular', 'Rövanş', 'Odalar', 'YouTube']);
  await page.locator('#btnMasterConsole').click();
  await expect(page.locator('#consoleMenuPopup')).toBeVisible();
  await expect(page.locator('#consoleMenuPopup')).not.toContainText('Tüm Sorular');
  await page.locator('#btnMasterConsole').click();
  await shortcuts.first().click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
});
