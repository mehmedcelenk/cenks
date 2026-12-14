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

test('rövanşta doğru çözülen soru rövanş listesinden düşer ve ders seçimi rövanş modunu korur', async ({ page }) => {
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
  await page.locator('[data-action="toggle-setup-subject"][data-subject="TDE"]').click();
  await page.locator('[data-action="setup-next-step"]').click();
  await page.locator('.rp-chip').first().click();
  await page.locator('#btnSaveResponsibleCourses').click();
  await expect(page.locator('#profileScreen')).toBeHidden();

  // Ana sayfadan seçilen derse gir
  await page.locator('[data-action="welcome-open-subject"]').first().click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();

  // İlk soruyu yanlış işaretle (iki tık)
  const firstCard = page.locator('.booklet-question').first();
  const qid = await firstCard.getAttribute('data-qid');
  const firstOpt = firstCard.locator('.optical-choice-row[data-letter]').first();
  await firstOpt.click();
  await firstOpt.click();
  // Eğer ilk şık doğruysa ikinci şıkla başka bir soruyu yanlış yap, yoksa devam et
  const status = await firstCard.getAttribute('data-user-status');
  let targetQid = qid;
  if (status === 'correct') {
    const secondCard = page.locator('.booklet-question').nth(1);
    targetQid = await secondCard.getAttribute('data-qid');
    const opts = secondCard.locator('.optical-choice-row[data-letter]');
    await opts.first().click();
    await opts.first().click();
    if ((await secondCard.getAttribute('data-user-status')) === 'correct') {
      const thirdCard = page.locator('.booklet-question').nth(2);
      targetQid = await thirdCard.getAttribute('data-qid');
      await thirdCard.locator('.optical-choice-row[data-letter]').last().click();
      await thirdCard.locator('.optical-choice-row[data-letter]').last().click();
    }
  }

  // Rövanş moduna geç
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnUnifiedRematch').click();
  const rematchCard = page.locator(`.booklet-question[data-qid="${targetQid}"]`);
  await expect(rematchCard).toBeVisible();

  // Rövanşta farklı bir şıkka iki kez tıkla
  const wrongVal = await rematchCard.evaluate(el => el.getAttribute('data-user-mark'));
  const candidate = rematchCard.locator(`.optical-choice-row[data-letter]:not([data-letter="${wrongVal}"])`).first();
  await candidate.click();
  await candidate.click();
  const afterStatus = await rematchCard.getAttribute('data-user-status');
  expect(['correct', 'incorrect']).toContain(afterStatus);
  if (afterStatus === 'correct') {
    await page.locator('#btnUnifiedTrigger').click();
    await page.locator('#btnUnifiedRematch').click();
    await expect(page.locator(`.booklet-question[data-qid="${targetQid}"]`)).toHaveCount(0);
  }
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
