// Finish the selected program using its first available subject and term.
export async function saveSelectedProgram(page) {
  const firstNext = page.locator('[data-action="setup-next-step"]');
  if (await firstNext.count()) await firstNext.click();
  await page.locator('[data-action="toggle-setup-subject"]').first().click();
  const next = page.locator('[data-action="setup-next-step"]');
  if (await next.count()) {
    await next.click();
    await page.locator('[data-action="toggle-responsible-course"]').first().click();
  } else if (await page.locator('#btnSaveResponsibleCourses').isDisabled() && await page.locator('[data-action="toggle-responsible-course"]').count()) {
    await page.locator('[data-action="toggle-responsible-course"]').first().click();
  }
  await page.locator('#btnSaveResponsibleCourses').click();
}
