import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';

test.skip('soru türü değişir, tema gösterilir ve paket yoksa açıklama sunulur (v2.6: [data-question-source] çekmeceden kaldırıldı)', async ({ page }) => {
  await isolateRemoteData(page);
  await page.goto('/');
  await page.locator('[data-action="welcome-enter-guest"]').click();
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  const card = page.locator('.booklet-question').first();
  await expect(card).toBeVisible();
  const parentId = Number(await card.getAttribute('data-qid'));
  let missing = false;
  await page.route('**/data/games/variants/*.json', async route => {
    if (missing) return route.fulfill({ status: 404 });
    const subject = route.request().url().split('/').pop().replace('.json', '');
    return route.fulfill({ json: [{ id: `gen_${parentId}_1`, parent_question_id: parentId, subject,
      tema: 'satranç', soru: 'Tema sorusu', secenekler: { A: 'Bir', B: 'İki', C: 'Üç', D: 'Dört' },
      dogru_cevap: 'A', varyant_tohumu: 1, source: 'test' }] });
  });
  await page.locator('#topCenterBadge').click();
  const original = page.locator('[data-question-source="original"]');
  const variants = page.locator('[data-question-source="variants"]');
  await expect(original).toHaveAttribute('aria-pressed', 'true');
  await variants.click();
  await expect(variants).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-role="variant-theme"]').first()).toHaveText('satranç');
  await original.click();
  await expect(original).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-role="variant-theme"]')).toHaveCount(0);
  missing = true;
  await variants.click();
  await expect(page.locator('#drawerTopicList')).toContainText('Bu ders için oyunlaştırılmış soru bulunamadı');
  await expect(page.locator('#bookletPagesContainer')).toContainText('Çıkmış Sorular');
});
