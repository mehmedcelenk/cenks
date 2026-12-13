import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { StorageKeys } from '../../../src/shared/storage-keys.ts';

export const TEST_AUTH_SESSION = JSON.stringify({
  accessToken: 'e2e-test-token',
  refreshToken: 'e2e-test-refresh',
  expiresAt: Math.floor(Date.now() / 1000) + 86400,
  user: { id: 'e2e-user-1', email: 'ali@cenks.test', username: 'Ali', displayName: 'Ali' },
});

export async function seedAuth(page) {
  await page.addInitScript(({ authKey, sessionJson }) => {
    if (!localStorage.getItem(authKey)) localStorage.setItem(authKey, sessionJson);
  }, { authKey: StorageKeys.AUTH_SESSION, sessionJson: TEST_AUTH_SESSION });
}

// Konsol hataları ve yakalanmamış istisnalar; ağ sahtelemesinden gelen 404/503 gürültüsü hariç.
const NOISE = [/Failed to load resource/i, /net::ERR_/i, /\/rest\/v1\//, /\/auth\/v1\//];

export function collectConsoleErrors(page) {
  const errors = [];
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
  page.on('console', msg => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (!NOISE.some(rx => rx.test(text))) errors.push(`console: ${text}`);
  });
  return errors;
}

// Ciddi (serious/critical) erişilebilirlik ihlalleri testi düşürür; kalanlar rapora yazılır.
export async function expectNoSevereA11y(page, label, testInfo) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const summary = results.violations.map(v => ({
    id: v.id, impact: v.impact, nodes: v.nodes.length, target: v.nodes[0]?.target?.join(' '),
  }));
  await testInfo.attach(`axe-${label}.json`, { body: JSON.stringify(summary, null, 2), contentType: 'application/json' });
  const severe = summary.filter(v => v.impact === 'critical');
  expect(severe, `${label}: kritik a11y ihlalleri`).toEqual([]);
}

export async function expectStableScreenshot(page, name) {
  await expect(page).toHaveScreenshot(name, {
    animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.03, fullPage: false,
  });
}
