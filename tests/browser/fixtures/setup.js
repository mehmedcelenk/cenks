// Finish the selected program using its first available subject and term.
export async function saveSelectedProgram(page) {
  const firstNext = page.locator('[data-action="setup-next-step"]');
  if (await firstNext.count()) await firstNext.click();
  await page.locator('[data-action="toggle-setup-subject"], [data-action="toggle-responsible-course"]').first().click();
  const next = page.locator('[data-action="setup-next-step"]');
  if (await next.count()) {
    await next.click();
    await page.locator('[data-action="toggle-responsible-course"]').first().click();
  }
  await page.locator('#btnSaveResponsibleCourses').click();
  await page.locator('#btnCloseProfileScreen').click();
}

export async function asTeacher(page) {
  await page.route('**/rest/v1/rpc/get_my_organization', route => route.fulfill({ json: {
    id: 'org-e2e-1', name: 'Test Kurumu', invite_code: 'TEST1234', plan: 'institutional',
    role: 'teacher', plan_expires_at: null, joined_at: '2026-11-01T00:00:00Z',
  } }));
}
