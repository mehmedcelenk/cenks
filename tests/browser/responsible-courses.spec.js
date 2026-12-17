import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

test('zorunlu kurulum seçimi kaydedip bekleyen soru geçişini sürdürür', async ({ page }) => {
  await isolateRemoteData(page, { responsibleCourses: false });
  await page.route('**/auth/v1/**', route => route.fulfill({ json: {
    access_token: 'token', refresh_token: 'refresh', expires_in: 86400,
    user: { id: 'setup-user', email: 'setup@example.test', user_metadata: { username: 'setup', display_name: 'setup' } },
  } }));
  await page.route('**/rest/v1/user_profiles**', route => route.fulfill({
    json: [{ id: 'setup-user', username: 'setup', display_name: 'setup', account_role: 'student' }],
  }));
  await page.goto('/');
  await page.locator('#authEmailInput').fill('setup@example.test');
  await page.locator('#btnAuthContinueInline').click();
  await page.locator('#authPasswordInput').fill('password123');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authUserNameDisplay')).toHaveText('setup');
  await expect(page.locator('#profileProgramSelector')).toBeVisible();
  await expect(page.locator('.bottom-navigation')).toBeVisible();
  await expect(page.locator('#btnSetupSignout')).toBeVisible();
  for (const id of ['btnBottomQuestions', 'btnUnifiedTrigger', 'topRoomPill', 'btnMasterConsole']) {
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
  await expect(page.locator('#welcomePortal')).toBeHidden();
  await expect(page.locator('[data-action="toggle-setup-subject"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#profileScreen')).toBeVisible();
  await expect(page.locator('[data-action="cancel-profile-edit-mode"]')).toHaveCount(0);
  await page.locator('[data-action="setup-next-step"]').click();
  await expect(page.locator('#profileProgramSelector')).toHaveCount(0);
  await expect(page.locator('#btnSaveResponsibleCourses')).toBeDisabled();
  await page.locator('[data-action="toggle-setup-subject"][data-subject="TDE"]').click();
  await page.locator('[data-action="setup-next-step"]').click();
  await expect(page.locator('#btnSaveResponsibleCourses')).toBeDisabled();
  await page.locator('.rp-chip').first().click();
  await page.locator('#btnSaveResponsibleCourses').click();
  await expect(page.locator('#profileScreen')).toBeHidden();
  await expect(page.locator('.bottom-navigation')).toBeVisible();
  await expect(page.locator('#btnSetupSignout')).toBeHidden();
  await expect(page.locator('#btnUnifiedTrigger')).toBeVisible();
  await page.locator('#btnUnifiedTrigger').click();
  await expect(page.locator('#unifiedDropdownMenu #btnBottomQuestions')).toBeVisible();
});

test('yeni kayıt doğrudan yalıtılmış kurulum ekranına açılır', async ({ page }) => {
  await isolateRemoteData(page, { responsibleCourses: false });
  await page.route('**/rest/v1/rpc/find_email_by_identifier', route => route.fulfill({ json: null }));
  let offline = true;
  await page.route('**/rest/v1/rpc/is_username_available', route =>
    route.fulfill(offline ? { status: 503 } : { json: true }));
  await page.route('**/auth/v1/**', route => route.fulfill({ json: {
    access_token: 'token', refresh_token: 'refresh', expires_in: 86400,
    user: { id: 'new-user', email: 'new@example.test', user_metadata: { username: 'newuser', display_name: 'New User' } },
  } }));
  await page.route('**/rest/v1/user_profiles**', route => route.fulfill({
    json: [{ id: 'new-user', username: 'newuser', display_name: 'Yeni Kullanıcı', account_role: 'student' }],
  }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#authEmailInput').fill('newuser');
  await page.locator('#btnAuthContinueInline').click();
  await page.locator('.welcome-auth-notfound-btn[data-action="welcome-start-signup-with-id"]').click();
  await page.locator('#authFirstNameInput').fill('Yeni');
  await page.locator('#authLastNameInput').fill('Kullanıcı');
  await page.locator('#authPasswordInput').fill('password123');
  await page.locator('#authPasswordConfirmInput').fill('password123');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authDialogError')).toContainText('Kullanıcı adı kontrol edilemedi');
  await expect(page.locator('#btnAuthSubmit')).toBeEnabled();
  offline = false;
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#profileProgramSelector')).toBeVisible();
  await expect(page.locator('#btnSetupSignout')).toBeVisible();
  for (const id of ['btnBottomQuestions', 'btnUnifiedTrigger', 'topRoomPill', 'btnMasterConsole']) {
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
  await expect(page.locator('#welcomePortal')).toBeHidden();
  await page.locator('#btnSetupSignout').click();
  await expect(page.locator('#profileScreen')).toBeHidden();
  await expect(page.locator('#welcomeMainSection')).toBeVisible();
  await expect(page.locator('#welcomeAuthSection')).toBeHidden();
});

test('tek dönemli programda dönem adımı atlanır ve profil düzenlemesi iptal edilir', async ({ page }) => {
  await isolateRemoteData(page, { responsibleCourses: false });
  await page.goto('/');
  await page.locator('[data-action="welcome-enter-guest"]').click();
  await page.locator('#btnMasterConsole').click();
  await page.locator('#btnOpenProfileScreen').click();
  await page.locator('[data-action="edit-profile-courses"]').click();
  await page.locator('[data-program="TYT"]').click();
  await expect(page.locator('body')).not.toHaveClass(/setup-required-active/);
  await expect(page.locator('#profileScreen .ps-inline-editor')).toBeVisible();
  await page.locator('[data-action="toggle-setup-subject"]').first().click();
  await expect(page.locator('#btnSaveResponsibleCourses')).toBeEnabled();
  await page.locator('#btnSaveResponsibleCourses').click();
  await expect(page.locator('#profileActiveProgramLabel')).toHaveText('TYT');
  await page.locator('#btnCloseProfileScreen').click();
  await page.locator('.home-shortcuts [data-action="bottom-nav-questions"]').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await page.locator('#btnMasterConsole').click();
  await page.locator('#btnOpenProfileScreen').click();
  await expect(page.locator('[data-action="edit-profile-courses"]')).toBeVisible();
  await page.locator('[data-action="edit-profile-courses"]').click();
  await page.locator('[data-program="AOO"]').click();
  await page.locator('[data-action="cancel-profile-edit-mode"]').click();
  await expect(page.locator('#profileActiveProgramLabel')).toHaveText('TYT');
});
