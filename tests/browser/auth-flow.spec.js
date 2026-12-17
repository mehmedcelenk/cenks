import { test, expect } from '@playwright/test';

import { StorageKeys } from '../../src/shared/storage-keys.ts';
import { isolateRemoteData } from './fixtures/network.js';

async function openLogin(page) {
  await isolateRemoteData(page);
  await page.route('**/rest/v1/rpc/find_email_by_identifier', async route => {
    const body = route.request().postDataJSON?.() || {};
    const id = String(body.identifier || '').toLowerCase();
    const json = id === 'mevcutkullanici' ? 'mevcutkullanici@users.anlatansorular.com' : null;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
  });
  await page.goto('/');
  await expect(page.locator('#welcomeAuthSection')).toBeVisible();
}

test('giriş ekranı ilk açılışta sade ve 2 adımlı iCloud akışıyla çalışır', async ({ page }) => {
  await openLogin(page);

  await expect(page.locator('#authHeadRow')).toBeHidden();
  await expect(page.locator('#authEmailInput')).toBeVisible();
  await expect(page.locator('#btnAuthContinueInline')).toBeHidden();
  await expect(page.locator('#authPasswordInput')).toBeHidden();
  await expect(page.locator('#btnAuthSubmit')).toBeHidden();
  await expect(page.locator('#authNoAccountHint')).toBeVisible();
  await expect(page.locator('.welcome-org-pro-btn')).toHaveCount(0);

  await page.fill('#authEmailInput', 'yokboylebiri');
  await expect(page.locator('#btnAuthContinueInline')).toBeVisible();
  await page.click('#btnAuthContinueInline');
  await expect(page.locator('#authNotFoundPrompt')).toBeVisible();

  await page.click('.welcome-auth-notfound-btn');
  await expect(page.locator('#authUsernameInput')).toHaveValue('yokboylebiri');
  await expect(page.locator('#authNameRow')).toBeVisible();
  await expect(page.locator('#authPasswordInput')).toBeHidden();
  await expect(page.locator('#btnAuthSubmit')).toBeHidden();

  await page.fill('#authFirstNameInput', 'Ali');
  await page.fill('#authLastNameInput', 'Veli');
  await expect(page.locator('#authPasswordInput')).toBeVisible();
  await expect(page.locator('#authPasswordConfirmInput')).toBeHidden();

  await page.fill('#authPasswordInput', '123456');
  await expect(page.locator('#authPasswordConfirmInput')).toBeVisible();
  await page.fill('#authPasswordConfirmInput', '123456');
  await expect(page.locator('#btnAuthSubmit')).toBeVisible();

  await page.click('#btnAuthBackToSignin');
  await expect(page.locator('#authHeadRow')).toBeHidden();
  await expect(page.locator('#authEmailInput')).toBeVisible();

  await page.fill('#authEmailInput', 'mevcutkullanici');
  await page.click('#btnAuthContinueInline');
  await expect(page.locator('#authPasswordInput')).toBeVisible();
  await expect(page.locator('#btnAuthSubmit')).toBeVisible();
  await page.fill('#authPasswordInput', 'gizli123');
  await expect(page.locator('#authNameRow')).toBeHidden();
  await expect(page.locator('#authPasswordConfirmInput')).toBeHidden();
});

test('hesap güncelleme ve misafir akışları çalışır', async ({ page }) => {
  await openLogin(page);

  await page.click('[data-action="welcome-set-auth-update"]');
  await expect(page.locator('#authNoticeText')).toHaveText('Hesap Güncelle');
  await expect(page.locator('#authUpdateFields')).toBeVisible();
  await expect(page.locator('#btnAuthSubmit')).toBeVisible();
  await page.click('#btnAuthBackToSignin');
  await expect(page.locator('#authUpdateFields')).toBeHidden();

  await page.click('#btnGuestContinue');
  await expect(page.locator('#welcomeAuthSection')).toBeHidden();
  await expect(page.locator('#welcomeMainSection')).toBeVisible();
});

test('hesap sahibi oda ekranından kurumsal planı açabilir', async ({ page }) => {
  await isolateRemoteData(page);
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    accessToken: 'test', refreshToken: 'test', user: { id: 'student' },
  })), StorageKeys.AUTH_SESSION);
  await page.goto('/');
  await page.click('#topRoomPill');
  await page.click('[data-action="org-open-upgrade"]');
  await expect(page.locator('#institutionalUpgradeModal')).toBeVisible();
  await expect(page.locator('[data-student-slider]')).toBeVisible();
  await page.click('[data-modal-action="close"]');
  await expect(page.locator('#institutionalUpgradeModal')).toHaveCount(0);
});
