import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

for (const width of [320, 1280]) {
  test(`Sabit alt menü ve profil • ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await isolateRemoteData(page);
    await page.addInitScript(() => {
      localStorage.setItem('aol_dock_position_v1', 'left');
      localStorage.setItem('aol_dock_collapsed_v1', 'true');
    });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const nav = page.locator('.bottom-navigation');
    await expect(nav).toBeHidden();
    await expect(page.locator('.welcome-org-pro-btn')).toHaveCount(0);
    await page.locator('#btnGuestContinue').click();
    const shortcuts = page.locator('#welcomeMainSection .home-shortcuts');
    await expect(shortcuts.locator('[data-action="bottom-nav-questions"]')).toBeVisible();
    expect(await shortcuts.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(nav.locator('.bottom-nav-label')).toHaveText(['EV', 'ODA', 'AYAR', 'DERS']);
    const box = await nav.boundingBox();
    expect(box.y).toBeGreaterThan(640);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await expect(nav.locator('[data-action*="dock"]')).toHaveCount(0);
    await page.locator('#btnMasterConsole').click();
    await page.locator('#btnOpenProfileScreen').click();
    await page.getByRole('button', { name: 'Bilgiler', exact: true }).click();
    await expect(page.locator('.ps-progress-points')).toBeVisible();
    await page.getByRole('button', { name: 'Ayarlar', exact: true }).click();
    await page.locator('[data-action="edit-profile-courses"]').click();
    await expect(page.locator('#btnSaveResponsibleCourses')).toBeHidden();
    await page.locator('.course-terms button').first().click();
    await expect(page.locator('#btnSaveResponsibleCourses')).toBeVisible();
    expect(await page.locator('.course-terms').evaluateAll(rows =>
      rows.every(row => row.scrollWidth <= row.clientWidth))).toBe(true);
    await page.locator('#btnSaveResponsibleCourses').click();
    await page.locator('#topCenterBadge').click();
    await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);
    const covers = page.locator('.book-cover-card');
    await expect(covers.first()).toBeVisible();
    expect(await covers.evaluateAll(rows => rows.every(row => {
      const title = row.querySelector('.book-cover-name').getBoundingClientRect();
      const num = row.querySelector('.book-cover-num').getBoundingClientRect();
      return title.right < num.left && Math.abs(title.y - num.y) < 6;
    }))).toBe(true);
  });
}

test('Mobil kalem, yazdırma ve rövanşta cevap kilidi', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await isolateRemoteData(page);
  await page.goto('/');
  await page.locator('#btnGuestContinue').click();
  await page.locator('#btnMasterConsole').click();
  await page.locator('.home-shortcuts [data-action="bottom-nav-questions"]').click();
  const card = page.locator('.booklet-question').first();
  await expect(card).toBeVisible();
  await expect(card.locator('.q-difficulty-badge')).toHaveCount(0);
  await page.locator('#btnMasterConsole').click();
  await page.locator('#consoleGroupTools summary').click();
  await page.locator('#btnScreenPen').click();
  await expect(page.locator('.screen-pen-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#btnMasterConsole').click();
  await page.locator('[data-action="open-pdf-dialog"]').click();
  await expect(page.locator('#printKeyGroup')).toBeHidden();
  await page.locator('#printColumns').selectOption('3');
  await page.locator('#printSize').selectOption('14');
  await page.evaluate(() => { window.print = () => { document.body.dataset.printed = 'yes'; }; });
  await page.locator('[data-action="execute-pdf-print"]').click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#bookletQuestionBody_1')).toHaveCSS('column-count', '3');
  await page.emulateMedia({ media: 'screen' });
  const correct = await card.getAttribute('data-correct');
  const wrong = card.locator(`.optical-choice-row:not([data-letter="${correct}"])`).first();
  const confirm = async () => {
    await wrong.click();
    await page.waitForTimeout(350);
    await wrong.click();
    await expect(card).toHaveAttribute('data-user-status', 'incorrect');
  };
  await confirm();
  await page.locator('.bottom-nav-home').click();
  await page.locator('.welcome-quick-btn[data-mode="rematch"]').click();
  await expect(card).toHaveAttribute('data-user-mark', '');
  await page.waitForTimeout(350);
  await wrong.click();
  await expect(card).toHaveAttribute('data-user-status', 'incorrect');
  const correctRow = card.locator(`.optical-choice-row[data-letter="${correct}"]`);
  await page.waitForTimeout(350);
  await correctRow.click();
  await page.waitForTimeout(350);
  await correctRow.click();
  await expect(card).toHaveAttribute('data-user-status', 'incorrect');
  await expect(card.locator('.revealed-correct')).toHaveCount(0);
  await expect(card.locator('.single-answer-banner')).toBeHidden();
});
