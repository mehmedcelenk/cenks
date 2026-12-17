import { test, expect } from '@playwright/test';
import { StorageKeys } from '../../src/shared/storage-keys.ts';
import { isolateRemoteData } from './fixtures/network.js';
import { readFileSync } from 'node:fs';

for (const width of [360, 1280]) {
  test('Anlatıcı çizimi ve cevabı gösterir, öğrenci cevabını değiştirmez • ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await isolateRemoteData(page);
    await page.addInitScript(key => {
      localStorage.setItem(key, JSON.stringify({
        accessToken: 'test', refreshToken: 'test', expiresAt: Math.floor(Date.now()/1000) + 3600,
        user: { id: 'e2e-user-1', username: 'test', displayName: 'Test' },
      }));
      Object.defineProperty(window, 'speechSynthesis', { value: {
        cancel() {}, speak(voice) { document.body.dataset.spoken = voice.text; },
      } });
    }, StorageKeys.AUTH_SESSION);
    const questions = JSON.parse(readFileSync('data/subjects/TDE.json', 'utf8'));
    await page.route('**/api/narrate?*', route => {
      const id = Number(new URL(route.request().url()).searchParams.get('id'));
      const q = questions.find(item => item.id === id);
      return route.fulfill({ json: {
        answer: q.dogru_cevap, focus: q.soru.slice(0, 8),
        steps: [{ say: 'İpucuna dikkat.', write: '<em>Not</em>', diagram: { kind: 'flow', labels: ['Söz', 'Anlam'] } }],
        reasons: Object.fromEntries(Object.keys(q.secenekler).map(k => [k, k + ' açıklaması'])),
      } });
    });
    await page.goto('/');
    await page.locator('.home-shortcuts [data-action="bottom-nav-questions"]').click();
    const card = page.locator('.booklet-question').first();
    await card.locator('[data-action="toggle-question-features"]').click();
    await card.locator('[data-action="narrate-question"]').click();
    const dialog = page.locator('.lesson-player');
    await expect(dialog).toContainText('Yapay zekâ');
    await expect(page.locator('body')).toHaveAttribute('data-spoken', /.+/);
    await dialog.getByText('Duraklat').click();
    const next = dialog.getByText('İleri');
    await next.click();
    await expect(dialog.locator('mark')).toBeVisible();
    await expect(dialog.locator('svg path')).toBeVisible();
    await expect(dialog.locator('em')).toHaveCount(0);
    await next.click();
    await expect(dialog.locator('.lesson-answer')).toHaveCount(1);
    await next.click();
    await expect(dialog.locator('.lesson-reject')).toHaveCount(1);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(card.locator('.marked-correct,.marked-incorrect')).toHaveCount(0);
  });
}
