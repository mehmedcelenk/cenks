import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

function mockStudentAuth(page, userId = 'e2e-student-1', username = 'talebe1') {
  const savedRows = new Map([[userId, {
    user_id: userId,
    choices: {},
    starred: [],
    rematch: [],
    eliminated_choices: {},
    responsible_courses: { AOIHL: ['TÜRK DİLİ VE EDEBİYATI 1'] },
    stars: 10,
    ai_points: 200,
  }]]);
  return {
    savedRows,
    async install() {
      await isolateRemoteData(page, { responsibleCourses: true });
      await page.route('**/auth/v1/**', route => route.fulfill({ json: {
        access_token: 'tok-e2e',
        refresh_token: 'ref-e2e',
        expires_in: 86400,
        user: { id: userId, email: `${username}@users.cenks.hiyel.studio`, user_metadata: { username, display_name: 'Deneme Talebe' } },
      } }));
      await page.route('**/rest/v1/user_profiles**', route => route.fulfill({
        json: [{ id: userId, username, display_name: 'Deneme Talebe', account_role: 'student' }],
      }));
      await page.route('**/rest/v1/user_progress**', async route => {
        const req = route.request();
        if (req.method() === 'POST') {
          const body = req.postDataJSON();
          savedRows.set(userId, body);
          return route.fulfill({ status: 201, body: '' });
        }
        const row = savedRows.get(userId);
        return route.fulfill({ json: row ? [row] : [] });
      });
    },
  };
}

test('rövanşta doğru çözülen soru yeniden açılan rövanş listesinden düşer', async ({ page }) => {
  const mock = mockStudentAuth(page, 'e2e-rematch-user', 'rematch1');
  await mock.install();
  await page.goto('/');

  await page.locator('#authEmailInput').fill('rematch1@example.test');
  await page.locator('#btnAuthContinueInline').click();
  await page.locator('#authPasswordInput').fill('password123');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authUserNameDisplay')).toHaveText('Deneme Talebe');

  // Kurulum ekranında TDE dersini seçip kaydet
  await expect(page.locator('#profileScreen')).toBeVisible();
  await page.locator('[data-action="setup-next-step"]').click();
  await page.locator('[data-action="toggle-responsible-course"][data-ders^="TÜRK DİLİ"]').first().click();
  await page.locator('[data-action="setup-next-step"]').click();
  await page.locator('#btnSaveResponsibleCourses').click();
  await expect(page.locator('#profileScreen')).toBeHidden();

  // Ana sayfadan seçilen derse gir
  await page.locator('.home-shortcuts [data-action="bottom-nav-questions"]').first().click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();

  const firstCard = page.locator('.booklet-question').first();
  const targetQid = await firstCard.getAttribute('data-qid');
  const correct = await firstCard.getAttribute('data-correct');
  const wrong = firstCard.locator(`.optical-choice-row:not([data-letter="${correct}"])`).first();
  await wrong.click();
  await page.waitForTimeout(350);
  await wrong.click();
  await expect(firstCard).toHaveAttribute('data-user-status', 'incorrect');

  // Rövanş moduna geç
  await page.locator('[data-action="welcome-home"]').click();
  await page.locator('.home-shortcuts [data-mode="rematch"]').click();
  const rematchCard = page.locator(`.booklet-question[data-qid="${targetQid}"]`);
  await expect(rematchCard).toBeVisible();

  await page.waitForTimeout(350);
  await rematchCard.locator(`.optical-choice-row[data-letter="${correct}"]`).click();
  await expect(rematchCard).toHaveAttribute('data-user-status', 'correct');
  await page.locator('[data-action="welcome-home"]').click();
  await page.locator('.home-shortcuts [data-mode="rematch"]').click();
  await expect(rematchCard).toHaveCount(0);
});

test('mevcut oturum varken ?oda= karekodu okutulduğunda yeni rastgele hesap açılmaz', async ({ page }) => {
  const mock = mockStudentAuth(page, 'e2e-qr-user', 'qrkeep1');
  await mock.install();
  let signupCalled = false;
  await page.route('**/auth/v1/signup**', route => {
    signupCalled = true;
    return route.fulfill({ status: 400, json: { error: 'should_not_signup' } });
  });

  await page.goto('/');
  await page.locator('#authEmailInput').fill('qrkeep1@example.test');
  await page.locator('#btnAuthContinueInline').click();
  await page.locator('#authPasswordInput').fill('password123');
  await page.locator('#btnAuthSubmit').click();
  await expect(page.locator('#authUserNameDisplay')).toHaveText('Deneme Talebe');

  // Aynı tarayıcıda ?oda= QR linki aç
  await page.goto('/?oda=TESTROOM');
  await page.waitForTimeout(400);
  expect(signupCalled).toBe(false);
  await expect(page.locator('#authUserNameDisplay')).toHaveText('Deneme Talebe');
});
