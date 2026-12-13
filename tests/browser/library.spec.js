import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

test.skip('Kütüphane seçeneği menüde görünür ve katalog açılır (v2.6: #btnUnifiedNotes menüden kaldırıldı)', async ({ page }) => {
  await isolateRemoteData(page);
  await page.goto('/');
  await page.locator('[data-action="welcome-enter-guest"]').click();
  await page.locator('#btnUnifiedTrigger').click();
  await expect(page.locator('#btnUnifiedNotes')).toBeVisible();
  await page.locator('#btnUnifiedNotes').click();
  await expect(page.locator('.library-catalog')).toBeVisible();
});
