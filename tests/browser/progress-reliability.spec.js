import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';
import { StorageKeys, progressStorageKey } from '../../src/shared/storage-keys.ts';
import { SAME_QUESTION_MS } from '../../src/shared/answer-timing.ts';

for (const width of [390, 1280]) {
  test(`Cevap kaydı başarısız olunca uyarı görünür ve kayıt düzelince kalkar • ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await isolateRemoteData(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('#btnGuestContinue').click();
    await page.locator('#topCenterBadge').click();
    await page.locator('#btnDrawerStart').click();
    const card = page.locator('#bookletPagesContainer .booklet-question').first();
    const choice = card.locator('.optical-choice-row[data-letter="A"]');
    const key = progressStorageKey(StorageKeys.USER_CHOICES, 'guest');
    await page.evaluate(key => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name !== key) return write.call(this, name, value);
        Storage.prototype.setItem = write;
        throw new DOMException('Full', 'QuotaExceededError');
      };
    }, key);
    await choice.click();
    await page.waitForTimeout(SAME_QUESTION_MS + 50);
    await choice.click();
    const warning = page.getByRole('alert').filter({ hasText: 'bu cihaza kaydedilemedi' });
    await expect(warning).toBeVisible();
    expect(await warning.evaluate(el => el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(warning).toHaveCount(0);
    const id = await card.getAttribute('data-qid');
    expect(await page.evaluate(({ key, id }) => JSON.parse(localStorage.getItem(key))[id], { key, id })).toBe('A');
  });
}

test('Geciken ders verisi gelene kadar kurulum açılmaz', async ({ page }) => {
  await isolateRemoteData(page, { responsibleCourses: false });
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({
      accessToken: 'test', refreshToken: 'test', user: { id: 'delayed' },
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    }));
  }, StorageKeys.AUTH_SESSION);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/rest/v1/user_progress**', async route => {
    if (route.request().method() === 'POST') return route.fulfill({ status: 201 });
    await gate;
    await route.fulfill({ json: [{ choices: {}, responsible_courses: { AOIHL: ['TÜRK DİLİ VE EDEBİYATI – 1'] } }] });
  });
  const request = page.waitForRequest('**/rest/v1/user_progress**');
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await request;
  // Eski 1400 ms zamanlayıcı, veri gelmeden kurulum açıyordu.
  await page.waitForTimeout(1600);
  await expect(page.locator('#profileProgramSelector')).toBeHidden();
  const saved = page.waitForRequest(r => r.url().includes('/user_progress') && r.method() === 'POST');
  release();
  expect((await saved).postDataJSON().responsible_courses.AOIHL).toContain('TÜRK DİLİ VE EDEBİYATI – 1');
  await expect(page.locator('#profileProgramSelector')).toBeHidden();
});

test('Bağlantı geri gelince başarısız bulut yazımı bir kez tekrarlanır', async ({ page }) => {
  await isolateRemoteData(page);
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({
      accessToken: 'test', refreshToken: 'test', user: { id: 'user-1' },
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
    }));
  }, StorageKeys.AUTH_SESSION);
  const writes = [];
  await page.route('**/rest/v1/user_progress**', route => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: [{ choices: { 88: 'A' } }] });
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: writes.length === 1 ? 503 : 201 });
  });
  const failed = page.waitForResponse(r => r.url().includes('/user_progress') && r.status() === 503);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await (await failed).finished();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1].choices).toEqual({ 88: 'A' });
  expect(writes[1].user_id).toBe('user-1');
});
