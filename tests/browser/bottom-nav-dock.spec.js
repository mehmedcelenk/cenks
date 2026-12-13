import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

for (const viewport of [{ width: 1280, height: 800 }, { width: 320, height: 700 }]) {
  test.skip(`dock positions fit and persist at ${viewport.width}px (v2.6: #btnConsoleDockPosition menüden kaldırıldı)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await isolateRemoteData(page);
    await page.goto('/');
    await page.locator('[data-action="welcome-enter-guest"]').click();
    await page.locator('#btnUnifiedTrigger').click();
    await page.locator('#btnBottomQuestions').click();
    await expect(page.locator('.booklet-question').first()).toBeVisible();
    const nav = page.locator('.bottom-navigation');
    await expect(page.locator('#unifiedDropdownMenu #btnBottomQuestions')).toHaveCount(1);
    for (const dark of [false, true]) {
      await page.evaluate(value => document.body.classList.toggle('dark-mode', value), dark);
      const colors = await page.locator('#btnUnifiedTrigger svg').evaluate(el => ({
        stroke: getComputedStyle(el).stroke, fill: getComputedStyle(el).fill,
        color: getComputedStyle(el).color,
      }));
      expect(colors.stroke).toBe(colors.color);
      expect(colors.fill).toBe('none');
      await expect(page.locator('#btnUnifiedTrigger svg polyline')).toHaveAttribute('points', '14 2 14 8 20 8');
      await expect(page.locator('#btnUnifiedTrigger svg')).not.toHaveAttribute('width');
      await expect(page.locator('#btnUnifiedTrigger svg')).not.toHaveAttribute('height');
    }
    const menu = page.locator('#consoleMenuPopup');
    const button = page.locator('#btnConsoleDockPosition');
    const checkBox = async locator => {
      const box = await locator.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      const rail = await nav.boundingBox();
      expect(box.x >= rail.x + rail.width || box.x + box.width <= rail.x || box.y >= rail.y + rail.height || box.y + box.height <= rail.y).toBe(true);
    };
    await page.locator('#btnMasterConsole').click();
    await page.locator('#consoleGroupAppearance > summary').click();
    for (const [position, label] of [['left', 'Sol'], ['top', 'Üst'], ['right', 'Sağ'], ['bottom', 'Alt']]) {
      await button.click();
      await expect(menu).toHaveClass(/open/);
      await expect(page.locator('body')).toHaveAttribute('data-dock-position', position);
      await expect(button).toContainText(`Menü Konumu: ${label}`);
      const box = await nav.boundingBox();
      expect(['left', 'right'].includes(position) ? box.height > box.width : box.width > box.height).toBe(true);
      await checkBox(menu);
      const targets = await nav.locator(':scope > button:visible, #btnUnifiedTrigger:visible, #btnMasterConsole:visible').evaluateAll(els => els.map(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height })));
      expect(targets.every(target => target.width >= 44 && target.height >= 44)).toBe(true);
      if (position === 'top') {
        const badge = await page.locator('.top-center-badge-container').boundingBox();
        expect(badge.y).toBeGreaterThanOrEqual(box.y + box.height);
      }
      await page.locator('#btnMasterConsole').click();
      await page.locator('#btnUnifiedTrigger').click();
      await expect(page.locator('#unifiedDropdownMenu')).toHaveClass(/is-open/);
      await checkBox(page.locator('#unifiedDropdownMenu'));
      await page.locator('#btnUnifiedTrigger').click();
      const collapse = page.locator('#btnDockCollapse');
      await collapse.click();
      await expect(collapse).toHaveAttribute('aria-expanded', 'false');
      await expect(nav.locator(':scope > :visible')).toHaveCount(1);
      const collapsedBox = await nav.boundingBox();
      expect(collapsedBox.width).toBe(44);
      expect(collapsedBox.height).toBe(44);
      await collapse.click();
      await expect(collapse).toHaveAttribute('aria-expanded', 'true');
      await page.locator('#btnMasterConsole').click();
    }
    await button.click();
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-dock-position', 'left');
    await page.emulateMedia({ media: 'print' });
    await expect(nav).toBeHidden();
    await expect(menu).toBeHidden();
    await expect(page.locator('#unifiedDropdownMenu')).toBeHidden();
  });
}

test('auth gate hides the navigation with saved positions', async ({ page }) => {
  await isolateRemoteData(page);
  await page.goto('/');
  for (const position of ['left', 'top']) {
    await page.evaluate(value => localStorage.setItem('aol_dock_position_v1', value), position);
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-dock-position', position);
    await page.evaluate(() => document.body.classList.add('auth-gate-active'));
    await expect(page.locator('.bottom-navigation')).toBeHidden();
  }
});
