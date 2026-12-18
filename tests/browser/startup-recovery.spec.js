import { test, expect } from '@playwright/test';

test('uygulama HTML yanıtı alınca cache bust ile tekrar dener, sonra elle yeniden denetir', async ({ page }) => {
  const requestedUrls = [];
  await page.route(/(?:\/src\/main\.js|\/assets\/app-[\w-]+\.js)/, async route => {
    requestedUrls.push(new URL(route.request().url()));
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html></html>' });
  });
  await page.goto('/');
  await expect.poll(() => requestedUrls.length).toBe(2);
  await expect(page.locator('#startupRecoveryNotice')).toBeVisible();
  expect(requestedUrls[1].searchParams.has('_startup_retry')).toBe(true);
  await page.getByRole('button', { name: 'Yeniden dene' }).click();
  await expect.poll(() => requestedUrls.length).toBe(3);
  await expect(page.locator('#startupRecoveryNotice')).toBeVisible();
  expect(requestedUrls[2].searchParams.has('_startup_retry')).toBe(true);
});

test('ilk modül yanıtı HTML olunca tek otomatik denemede açılır', async ({ page }) => {
  let requests = 0;
  await page.route(/\/assets\/app-[\w-]+\.js/, route => {
    if (++requests === 1) return route.fulfill({ contentType: 'text/html', body: '<html></html>' });
    return route.continue();
  });
  await page.goto('/');
  await expect(page.locator('#welcomePortal')).toBeVisible();
  expect(requests).toBe(2);
  await expect(page.locator('#startupRecoveryNotice')).toHaveCount(0);
});
