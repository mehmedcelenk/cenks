import { test, expect } from '@playwright/test';
import { createClassroomServer } from './fixtures/classroom.js';

const teacher = { id: '00000000-0000-4000-8000-000000000001', name: 'Öğretmen' };
const student = { id: '00000000-0000-4000-8000-000000000002', name: 'Öğrenci' };

test('çıkış hakkı ve soru detayı yenilemeden sonra korunur', async ({ context, page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const server = createClassroomServer();
  await server.install(context, teacher);
  await page.goto('/');
  await page.locator('#topRoomPill').click();
  await page.locator('[data-action="org-toggle-inline"][data-panel="start-room"]').click();
  await page.locator('#orgRoomNameInput').fill('12-A');
  await page.locator('[data-action="start-org-room-custom"]').click();
  await expect(page.locator('#topRoomPill')).toContainText('12-A');
  const room = [...server.rooms.values()][0];
  const now = Date.now();
  room.members.set(student.id, { userId: student.id, name: student.name, online: true,
    visible: true, answers: {}, joinedAt: now - 1200000, lastSeenAt: now });
  const select = tab => page.locator('#onlineTeacherPanel [data-tab="' + tab + '"]').click();
  const wheel = page.locator('#roomAllowanceWheel');
  const row = page.locator('#teacherStatsList .student-stat-row');
  await select('settings');
  for (let i = 0; i < 2; i++) await wheel.locator('[data-rw-prev]').click();
  await expect(wheel.locator('[data-rw-cur]')).toHaveText('3 dk');
  await select('stats');
  await expect(row).toHaveCount(1, { timeout: 10000 });
  await expect(row).not.toHaveClass(/is-sev-critical/);
  for (const [type, seconds] of [['AWAY', 240], ['RETURN', 59]]) {
    room.events.push({ id: String(room.events.length + 1), type, userId: student.id, name: student.name, at: now - seconds * 1000 });
  }
  await expect(row).toHaveClass(/is-sev-critical/, { timeout: 10000 });
  await row.locator('summary').first().click();
  await expect(row.getByText('Hiç soru çözmedi.')).toBeVisible();
  await expect(row).toContainText('3 dk 1 sn');
  await expect(row).toHaveCSS('border-top-color', 'rgb(239, 68, 68)');
  await expect(row.getByText('Hiç soru çözmedi.')).toBeInViewport({ ratio: 1 });
  expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator('#onlineActiveRoomSlot').screenshot({ path: testInfo.outputPath('rapor.png') });
  await page.reload();
  await expect(page.locator('#topRoomPill')).toContainText('12-A');
  await page.locator('#topRoomPill').click();
  await select('settings');
  await expect(wheel.locator('[data-rw-cur]')).toHaveText('3 dk');
  await select('stats');
  await expect(row).toHaveClass(/is-sev-critical/);
  await select('settings');
  for (let i = 0; i < 3; i++) await wheel.locator('[data-rw-prev]').click();
  await expect(wheel.locator('[data-rw-cur]')).toHaveText('∞');
  await select('stats');
  await expect(row).toHaveClass(/is-sev-good/);
  await select('settings');
  for (let i = 0; i < 3; i++) await wheel.locator('[data-rw-next]').click();
  await page.locator('#btnResetReportWindow').click();
  await select('stats');
  await expect(row).toHaveClass(/is-sev-good/);
});
