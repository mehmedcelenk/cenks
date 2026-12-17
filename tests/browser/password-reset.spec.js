import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

test('şifremi unuttum isteği genel onay gösterir ve kayıt alanları korunur', async ({ context, page }) => {
  await isolateRemoteData(context);
  let body;
  await context.route('**/auth/v1/recover', async route => {
    body = route.request().postDataJSON();
    await route.fulfill({ status: 200, json: {} });
  });
  await page.goto('/');
  await page.locator('#authNoAccountHint [data-action="welcome-start-signup-with-id"]').click();
  await expect(page.locator('#authUsernameInput')).toBeVisible();
  await page.fill('#authUsernameInput', 'yenikullanici');
  await page.fill('#authFirstNameInput', 'Ali');
  await page.fill('#authLastNameInput', 'Veli');
  await page.fill('#authPasswordInput', '123456');
  await expect(page.locator('#authPasswordConfirmInput')).toBeVisible();
  await page.locator('#btnAuthBackToSignin').click();
  await page.locator('#authEmailInput').fill('student@example.test');
  await page.locator('#btnAuthContinueInline').click();
  await page.locator('#btnForgotPassword').click();
  await expect(page.locator('#authPasswordInput')).toBeHidden();
  await page.locator('#authEmailInput').fill('student@example.test');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authNoticeText')).toContainText('Eğer bu e-posta adresiyle kayıtlı bir hesabınız varsa');
  expect(body.email).toBe('student@example.test');
});

test('kurtarma bağlantısı yeni şifre ekranını açar ve şifreyi günceller', async ({ context, page }) => {
  await isolateRemoteData(context);
  let request;
  await context.route('**/auth/v1/user', async route => {
    request = { method: route.request().method(), auth: route.request().headers().authorization, body: route.request().postDataJSON() };
    await route.fulfill({ json: { id: 'user1', email: 'student@example.test' } });
  });
  await page.goto('/#access_token=rec-tok-1&type=recovery');
  await expect(page.locator('#authRecoveryTitle')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#btnGuestContinue')).toBeHidden();
  await page.locator('#authPasswordInput').fill('password123');
  await page.locator('#authPasswordConfirmInput').fill('different');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authDialogError')).toContainText('eşleşmiyor');
  await page.locator('#authPasswordConfirmInput').fill('password123');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authNoticeText')).toContainText('Şifreniz güncellendi!');
  await expect(page.locator('#authEmailInput')).toBeVisible();
  expect(request).toEqual({ method: 'PUT', auth: 'Bearer rec-tok-1', body: { password: 'password123' } });
});

test('çıkış sonrası giriş ekranında menü gizlenir ve kullanıcı adı sıfırlanır', async ({ context, page }) => {
  await isolateRemoteData(context);
  await context.route('**/auth/v1/**', route => route.request().url().includes('/logout')
    ? route.fulfill({ status: 204 })
    : route.fulfill({ json: {
      access_token: 'token-student', refresh_token: 'refresh-student', expires_in: 86400,
      user: { id: 'student', email: 'student@example.test', user_metadata: { username: 'student', display_name: 'Ali Veli', full_name: 'Ali Veli' } },
    } }));
  await page.goto('/');
  await page.locator('#authEmailInput').fill('student@example.test');
  await page.locator('#btnAuthContinueInline').click();
  await page.locator('#authPasswordInput').fill('password123');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authUserNameDisplay')).toContainText('Ali');
  await page.locator('#btnMasterConsole').click();
  await page.locator('#btnOpenProfileScreen').click();
  await page.locator('[data-action="welcome-signout"]').click();
  await expect(page.locator('body')).toHaveClass(/auth-gate-active/);
  await expect(page.locator('.bottom-navigation')).toBeHidden();
  await expect(page.locator('#btnMasterConsole')).toBeHidden();
  await expect(page.locator('#authUserNameDisplay')).not.toContainText('Ali');
});
