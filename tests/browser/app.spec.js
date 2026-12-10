import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';
import { saveSelectedProgram } from './fixtures/setup.js';
import { StorageKeys, progressStorageKey } from '../../src/shared/storage-keys.ts';

const TEST_AUTH_SESSION = JSON.stringify({
  accessToken: 'e2e-test-token',
  refreshToken: 'e2e-test-refresh',
  expiresAt: Math.floor(Date.now() / 1000) + 86400,
  user: { id: 'e2e-user-1', email: 'ali@cenks.test', username: 'Ali', displayName: 'Ali' },
});

test.beforeEach(async ({ page }) => {
  await isolateRemoteData(page);
  await page.addInitScript(({ authKey, sessionJson }) => {
    if (!localStorage.getItem(authKey)) localStorage.setItem(authKey, sessionJson);
  }, { authKey: StorageKeys.AUTH_SESSION, sessionJson: TEST_AUTH_SESSION });
});

async function enterSinglePlayer(page) {
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await page.locator('#topCenterBadge').click();
  await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);
  await page.locator('.btn-close-drawer[data-action="close-subject-drawer"]').click();
}

async function openSinglePlayer(page) {
  await page.goto('/');
  await enterSinglePlayer(page);
}

test('karşılama portalı ilk açılışı sade tutar ve program seçimini derse taşır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await expect(page.locator('#welcomePortal')).toBeVisible();
  await expect(page.locator('#welcomePortal h1')).toHaveText('cenks.hiyel.studio');
  await expect(page.locator('.welcome-kicker')).toHaveCount(0);
  await expect(page.locator('#welcomeUserName')).toHaveCount(0);
  await expect(page.locator('[data-action="welcome-start-single"]')).toHaveCount(0);
  await expect(page.locator('#welcomePortal [data-program]')).toHaveCount(0);
  await expect(page.locator('#bookletPagesContainer')).toBeHidden();
  await expect(page.locator('.booklet-question')).toHaveCount(0);
  await expect(page.locator('.top-center-badge-container')).toBeHidden();
  await expect(page.locator('.bottom-navigation')).toBeVisible();

  await page.locator('#btnMasterConsole').click();
  await page.locator('#btnOpenProfileScreen').click();
  await page.locator('[data-action="edit-profile-courses"]').click();
  await page.locator('#profileProgramSelector [data-program="AOF"]').click();
  await expect(page.locator('#profileProgramSelector [data-program="AOF"]')).toHaveClass(/active/);
  await saveSelectedProgram(page);
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await page.locator('#topCenterBadge').click();
  await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);
  await expect(page.locator('#btnProgramAof')).toHaveCount(0);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) || 'null')?.subject, progressStorageKey(StorageKeys.RESUME_STATE, 'account:e2e-user-1'))).toBe('AOF_HADIS');
  await expect(page.locator('.top-center-badge-container')).toBeVisible();

  await page.locator('.btn-close-drawer[data-action="close-subject-drawer"]').click();
  await page.locator('#btnMasterConsole').click();
  await page.locator('[data-action="welcome-home"]').click();
  await expect(page.locator('#welcomePortal')).toBeVisible();
  await expect(page.locator('.top-center-badge-container')).toBeHidden();
});

// Classroom roles and cross-context behaviour are covered in classroom.spec.js.

test('ders, arama, cevaplar, görünüm ve İngilizce araçları çalışır', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openSinglePlayer(page);
  const option = page.locator('.optical-choice-row').first();
  const optionQid = await option.getAttribute('data-qid');
  const optionLetter = await option.getAttribute('data-letter');
  await option.click();
  await expect(option).toHaveClass(/marked/);
  await page.waitForTimeout(400);
  await option.click();
  await page.reload();
  await enterSinglePlayer(page);
  await expect(page.locator(`.booklet-question[data-qid="${optionQid}"] .optical-choice-row[data-letter="${optionLetter}"]`)).toHaveClass(/marked/);
  const savedCard = page.locator(`.booklet-question[data-qid="${optionQid}"]`);
  await savedCard.locator(`.optical-choice-row[data-letter="${optionLetter}"]`).click();
  await page.waitForTimeout(400);
  const otherOption = savedCard.locator(`.optical-choice-row:not([data-letter="${optionLetter}"])`).first();
  await otherOption.click();
  await page.waitForTimeout(400);
  await otherOption.click();
  await expect(savedCard).toHaveAttribute('data-user-mark', optionLetter);
  await page.locator('#btnUnifiedTrigger').click();
  await expect(page.locator('#btnUnifiedInstitution')).toContainText('Medrese');
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnMasterConsole').click();
  await page.locator('#consoleMenuPopup details').filter({ hasText: 'Araçlar' }).locator('summary').click();
  await expect(page.locator('[data-action="open-pdf-dialog"]')).toContainText('PDF / Yazdır');
  await page.locator('#consoleMenuPopup details').filter({ hasText: 'Araçlar' }).locator('summary').click();
  await page.locator('#btnMasterConsole').click();

  await page.locator('#topCenterBadge').click();
  await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);
  await expect(page.locator('#drawerTopicList')).toBeVisible();
  await page.locator('#btnSubjectDropdownTrigger').click();
  await page.locator('.dropdown-menu-item').filter({ hasText: 'İngilizce' }).click();
  await expect(page.locator('[data-action="toggle-question-meal"]').first()).toBeAttached();
  await page.locator('#btnLoadAllTopics').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await page.locator('[data-action="toggle-question-features"]').first().click();
  await expect(page.locator('[data-action="toggle-question-meal"]').first()).toBeVisible();
  const mealBtn = page.locator('[data-action="toggle-question-meal"]').first();
  await mealBtn.click();
  await expect(page.locator('.booklet-question.has-interlinear').first()).toBeVisible();
  await expect(page.locator('ruby.interlinear-word').first()).toBeVisible();
  await mealBtn.click();
  await expect(page.locator('.booklet-question.has-interlinear')).toHaveCount(0);

  // Ses butonu geçici olarak devre dışı bırakıldı, TR çeviri butonu kontrol ediliyor
  const translate = page.locator('[data-action="toggle-question-translation"][data-lang="tr"]').first();
  await expect(translate).toBeVisible();

  await translate.click();
  await page.locator('#topCenterBadge').click();
  await page.locator('#btnSubjectDropdownTrigger').click();
  await page.locator('.dropdown-menu-item').filter({ hasText: 'Türk Dili' }).click();
  await expect(page.locator('[data-action="toggle-question-meal"]')).toHaveCount(0);
  await page.locator('#btnLoadAllTopics').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
  await page.locator('[data-action="toggle-question-features"]').first().click();
  await page.locator('[data-action="eliminate-wrong-choice"]').first().click();
  await expect(page.locator('.optical-choice-row.marked-incorrect').first()).toBeVisible();
  await page.locator('#btnMasterConsole').click();
  await page.locator('#consoleGroupAppearance > summary').click();
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-action="cycle-column-count"]').click();
  }
  await expect(page.locator('.page-columns-body').first()).toHaveClass(/cols-1/);
  const otherGroup = page.locator('#consoleMenuPopup details').filter({ hasText: 'Araçlar' });
  await otherGroup.locator('summary').click();
  await expect(otherGroup).toHaveAttribute('open', '');
  await page.locator('[data-action="open-pdf-dialog"]').click();
  await expect(page.locator('#pdfDialogOverlay')).toHaveClass(/open/);
  // İçeriğe tıklama arka planın kapatma eylemini tetiklememeli.
  await page.locator('#pdfDialogOverlay .pdf-dialog-title').click();
  await expect(page.locator('#pdfDialogOverlay')).toHaveClass(/open/);
  await page.locator('button[data-action="close-pdf-dialog"]').click();
  await expect(page.locator('#pdfDialogOverlay')).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test('mobil genişlikte kitapçık açılır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSinglePlayer(page);
  await page.locator('#topCenterBadge').click();
  await expect(page.locator('#drawerTopicList')).toBeVisible();
});

test('sorular dikey akışta (stream) sorunsuz listelenir ve layout güncellemeleri çalışır', async ({ page }) => {
  await openSinglePlayer(page);
  await expect(page.locator('.booklet-page').first()).toBeVisible();

  const questionCount = await page.locator('.booklet-question').count();
  expect(questionCount).toBeGreaterThan(1);

  // Kartların dikey akışta görünür ve pozitif yüksekliğe sahip olduğunu doğrula
  const allCardsRendered = await page.evaluate(() => {
    const cards = document.querySelectorAll('.booklet-question');
    return cards.length > 0 && Array.from(cards).every(c => c.getBoundingClientRect().height > 40);
  });
  expect(allCardsRendered).toBe(true);

  // Toplam soru sayısı hapı mevcut olmalı
  await expect(page.locator('.page-num-pill')).toContainText('TOPLAM');

  // Layout değişiklik olayı akışı günceller
  await page.evaluate(() => {
    document.dispatchEvent(new Event('booklet:layoutchange'));
  });
  await expect(page.locator('.booklet-question').first()).toBeVisible();
});

test('3 ve 4 sütun seçimi masaüstünde uygulanır, mobilde her zaman 1 sütun kalır', async ({ page }) => {
  // Masaüstünde sütun seçimi uygulanmalı
  await page.setViewportSize({ width: 1200, height: 800 });
  await openSinglePlayer(page);
  await expect(page.locator('.booklet-page').first()).toBeVisible();

  await page.locator('#btnMasterConsole').click();
  await page.locator('#consoleGroupAppearance > summary').click();
  for (const columns of [3, 4]) {
    await page.locator('[data-action="cycle-column-count"]').click();
    await expect(page.locator('.page-columns-body').first()).toHaveClass(new RegExp(`cols-${columns}`));
    await expect.poll(() => page.locator('.page-columns-body').first().evaluate(element => {
      const cols = getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/);
      return cols.length;
    })).toBe(columns);
  }
  await page.locator('#btnMasterConsole').click();

  // Mobilde ise seçilen ayar ne olursa olsun her zaman 1 sütun olmalı
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator('.page-columns-body').first().evaluate(element => {
    const cols = getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/);
    return cols.length;
  })).toBe(1);
});

test('sınav kaynağı etiketi soru kartı araç satırını daraltmaz', async ({ page }) => {
  await openSinglePlayer(page);
  const card = page.locator('.booklet-question').first();
  const sourceTag = card.locator('.q-source-tag');
  await expect(sourceTag).toBeVisible();
  await expect(card.locator('.q-top-row .q-source-tag')).toHaveCount(0);
  expect(await sourceTag.evaluate(tag =>
    tag.previousElementSibling?.classList.contains('q-optical-options')
  )).toBe(true);
});

test('çoklu branş, çoklu kademe ve çoklu konu seçimi kitapçığı günceller', async ({ page }) => {
  await openSinglePlayer(page);

  // Çekmeceyi aç
  await page.locator('#topCenterBadge').click();
  await expect(page.locator('#drawerOverlay')).toHaveClass(/open/);

  await expect(page.locator('.drawer-header-brand')).toHaveText('Ders & Konu Seçimi');
  await expect(page.locator('.drawer-header #programToggleGroup')).toHaveCount(0);

  // TDE'de varsayılan olarak Dönemler sekmesinin ve çıkmış sınavların açıldığını doğrula
  await expect(page.locator('[data-tab="periods"]')).toHaveClass(/active/);
  await expect(page.locator('.drawer-exam-period-item').first()).toBeVisible();

  // "+" butonu ile yeni ders satırı ekle
  await page.locator('#btnAddSubjectRow').click();
  await expect(page.locator('.drawer-subject-row')).toHaveCount(2);

  // Konular sekmesine geç ve konu klasörlerinin döküldüğünü doğrula
  await page.locator('[data-tab="topics"]').click();
  await expect(page.locator('.drawer-subject-folder')).toHaveCount(2);

  // Change delegasyonu kontrolün sabit ID'sine bağımlı olmamalı.
  const intersection = page.locator('input[data-action="toggle-intersection"]');
  await intersection.evaluate(input => {
    input.id = 'intersection-registry-test';
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#lblDrawerTopicHeader')).toContainText('Ortak ∩');
  await intersection.evaluate(input => {
    input.checked = false;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.id = 'chkIntersectionSwitch';
  });
  await expect(page.locator('#lblDrawerTopicHeader')).not.toContainText('Ortak ∩');

  // İlk konuyu seç (grup akordiyonunu aç ve alt konuyu tıkla)
  await page.locator('.drawer-topic-group-header').first().click();
  const topicItem = page.locator('.drawer-topic-item').first();
  await expect(topicItem).toBeVisible();
  await topicItem.click();
  await expect(topicItem).toHaveClass(/selected/);

  // İkinci konuyu da seç
  const secondTopic = page.locator('.drawer-topic-item').nth(1);
  if (await secondTopic.count() > 0) {
    await secondTopic.click();
    await expect(secondTopic).toHaveClass(/selected/);
  }

  // Aksiyon butonu metninin "Tümünü Aç" ve seçilen konu sayısını yansıttığını doğrula
  await expect(page.locator('#btnLoadAllTopics')).toContainText('Tümünü Aç');

  // Kitapçığa yükle
  await page.locator('#btnLoadAllTopics').click();
  await expect(page.locator('#drawerOverlay')).not.toHaveClass(/open/);

  // Üst rozetin seçimi özetlediğini doğrula
  await expect(page.locator('#topCenterBadge')).toHaveAttribute('title', /Konu/);
  await expect(page.locator('.booklet-question').first()).toBeVisible();
});

