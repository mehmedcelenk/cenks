import { test, expect } from '@playwright/test';
import { createClassroomServer } from './fixtures/classroom.js';
import {
  collectConsoleErrors, expectNoSevereA11y, expectStableScreenshot,
} from './fixtures/quality.js';

const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
const viewports = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 375, height: 812 },
];

async function openBooklet(page) {
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
}

async function openProfile(page) {
  await page.locator('#btnMasterConsole').click();
  await page.locator('#btnOpenProfileScreen').click();
  await expect(page.locator('[data-action="edit-profile-courses"]')).toBeVisible();
}

async function openOnline(page) {
  await page.locator('#topRoomPill').click();
  await expect(page.locator('#onlineRoomModal')).toBeVisible();
}

const screens = [
  { key: 'home', open: async page => expect(page.locator('#welcomePortal')).toBeVisible() },
  { key: 'booklet', open: openBooklet },
  { key: 'profile', open: openProfile },
  { key: 'online', open: openOnline },
];

for (const vp of viewports) {
  for (const screen of screens) {
    test(`${screen.key} ekranı (${vp.name}): konsol hatasız, kritik a11y yok, görsel stabil`, async ({ page, context }, testInfo) => {
      await createClassroomServer().install(context, teacher);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const errors = collectConsoleErrors(page);
      await page.goto('/');
      await expect(page.locator('#welcomePortal')).toBeVisible();
      await screen.open(page);
      await page.waitForTimeout(400);
      await expectNoSevereA11y(page, `${screen.key}-${vp.name}`, testInfo);
      await expectStableScreenshot(page, `${screen.key}-${vp.name}.png`);
      expect(errors, 'konsol/sayfa hataları').toEqual([]);
    });
  }
}
