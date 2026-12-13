import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';
import { createClassroomServer } from './fixtures/classroom.js';
import { seedAuth, collectConsoleErrors } from './fixtures/quality.js';

const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };

async function openBooklet(page) {
  await page.locator('#btnUnifiedTrigger').click();
  await page.locator('#btnBottomQuestions').click();
  await expect(page.locator('.booklet-question').first()).toBeVisible();
}

async function markFirstOption(page, index) {
  const card = page.locator('.booklet-question').nth(index);
  const row = card.locator('.optical-choice-row').first();
  const letter = await row.getAttribute('data-letter');
  await row.click();
  await expect(row).toHaveClass(/marked/);
  await page.waitForTimeout(1300);
  await row.click();
  await expect(card).toHaveAttribute('data-user-status', /.+/);
  await page.waitForTimeout(1300);
  return { qid: await card.getAttribute('data-qid'), letter };
}

test('ağ kesilip gelince işaretlenen cevaplar kaybolmaz', async ({ page, context }) => {
  await isolateRemoteData(page);
  await seedAuth(page);
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await openBooklet(page);

  const before = await markFirstOption(page, 0);
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  const during = await markFirstOption(page, 1);
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));

  for (const { qid, letter } of [before, during]) {
    await expect(page.locator(`.booklet-question[data-qid="${qid}"]`)).toHaveAttribute('data-user-mark', letter);
  }

  await page.reload();
  await openBooklet(page);
  for (const { qid, letter } of [before, during]) {
    await expect(page.locator(`.booklet-question[data-qid="${qid}"]`)).toHaveAttribute('data-user-mark', letter);
  }
  expect(errors).toEqual([]);
});

test('canlı sınıf bağlantı kopunca çökmez, cevap korunur ve toparlanır', async ({ page, context }) => {
  const server = createClassroomServer();
  await server.install(context, teacher);
  const errors = collectConsoleErrors(page);
  await page.goto('/');
  await page.locator('#topRoomPill').click();
  await page.locator('[data-action="start-org-room"]').click();
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-role', 'host');
  await openBooklet(page);

  server.offline.add(teacher.id);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-connection', 'reconnecting');
  const marked = await markFirstOption(page, 0);

  server.offline.delete(teacher.id);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-connection', 'connected');
  await expect(page.locator(`.booklet-question[data-qid="${marked.qid}"]`)).toHaveAttribute('data-user-mark', marked.letter);
  await expect(page.locator('#topRoomPill')).toHaveAttribute('data-role', 'host');
  expect(errors).toEqual([]);
});
