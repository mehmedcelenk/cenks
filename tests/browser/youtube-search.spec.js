import { test, expect } from '@playwright/test';
import { isolateRemoteData } from './fixtures/network.js';
import { StorageKeys } from '../../src/shared/storage-keys.ts';

test('YouTube tüm kanallarda ve tek kanalda listeleri önce gösterir, tekrarları ayıklar ve devam eder', async ({ page }) => {
  await isolateRemoteData(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify(['A', 'B'])), StorageKeys.YOUTUBE_CHANNELS);
  const channelsMeta = ['A', 'B'].map(id => ({ channelId: id, input: id, title: id }));
  const video = (channelId, id) => ({
    channelId, channelTitle: channelId, title: 'Ders ' + id, videoId: channelId + id,
    thumbnailUrl: '', publishedAt: 0,
  });
  await page.route('**/api/org-videos?*', route => {
    const params = new URL(route.request().url()).searchParams;
    const ch = params.get('channelId');
    if (!ch) return route.fulfill({ json: { channelsMeta, videos: [video('A', 0), video('B', 0)] } });
    if (params.has('playlistId')) return route.fulfill({ json: { videos: [video(ch, 11)] } });
    if (params.has('continuation')) {
      const n = Number(params.get('continuation'));
      return route.fulfill({ json: { videos: [video(ch, 1), video(ch, n)], continuation: n === 2 ? '3' : null } });
    }
    if (params.get('q') === 'matematik') return route.fulfill({ json: {
      videos: [video(ch, 1)], continuation: '2',
      playlists: [{ channelId: ch, channelTitle: ch, title: ch + ' Matematik', playlistId: 'PL' + ch, videoCountText: '10' }],
    } });
    return route.fulfill({ json: { videos: [video(ch, 0)] } });
  });
  await page.goto('/');
  await page.locator('#btnGuestContinue').click();
  await expect(page.locator('.home-shortcuts button')).toHaveText(['Tüm Sorular', 'Rövanş', 'Odalar', 'YouTube']);
  await page.locator('.home-shortcuts [data-action="open-youtube-feed"]').click();
  const input = page.locator('#ytSearchInput');
  await expect(page.locator('.yt-channel-head[data-channel-id]')).toHaveCount(2);
  await input.fill('matematik');
  await expect(page.locator('.yt-results-heading')).toHaveText(['Oynatma listeleri (2)', 'Videolar (4)']);
  await page.locator('.yt-more-btn').click();
  await expect(page.locator('.yt-results-heading').last()).toHaveText('Videolar (6)');
  await page.locator('.yt-card').first().click();
  await expect(page.locator('.yt-title')).toHaveText('A Matematik');
  await page.locator('.yt-back-btn').click();
  await expect(input).toHaveValue('matematik');
  await input.fill('');
  await page.locator('.yt-channel-head[data-channel-id="A"]').click();
  await input.fill('matematik');
  await expect(page.locator('.yt-results-heading')).toHaveText(['Oynatma listeleri (1)', 'Videolar (2)']);
  await page.locator('.yt-more-btn').click();
  await expect(page.locator('.yt-results-heading').last()).toHaveText('Videolar (3)');
});
