import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlaylistsFromData, parseVideosFromData } from '../functions/api/yt-parser.ts';
import { buildClientCacheKey } from '../src/features/ai/ai-store.ts';

describe('YouTube parser (lockupViewModel + legacy)', () => {
  it('parses channel videos and continuation token while skipping Shorts', () => {
    const sample = {
      metadata: { channelMetadataRenderer: { title: 'Test Kanalı' } },
      contents: [
        {
          lockupViewModel: {
            contentId: 'abcDEF12345',
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            contentImage: {
              thumbnailViewModel: {
                image: { sources: [{ url: 'https://i.ytimg.com/vi/abcDEF12345/hq720.jpg' }] },
                overlays: [{ thumbnailBadgeViewModel: { text: '14:20' } }],
              },
            },
            metadata: {
              lockupMetadataViewModel: {
                title: { content: 'Türev Konu Anlatımı' },
                metadata: {
                  contentMetadataViewModel: {
                    metadataRows: [{ metadataParts: [{ text: { content: '12 B' } }, { text: { content: '3 gün önce' } }] }],
                  },
                },
              },
            },
          },
        },
        {
          lockupViewModel: {
            contentId: 'short123456',
            contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
            contentImage: { overlays: [{ thumbnailBadgeViewModel: { text: 'SHORTS' } }] },
            metadata: { lockupMetadataViewModel: { title: { content: 'Kısa Video' } } },
          },
        },
        {
          continuationItemRenderer: {
            continuationEndpoint: { continuationCommand: { token: 'NEXT_TOKEN_123' } },
          },
        },
      ],
    };

    const res = parseVideosFromData(sample, 'UC1234567890123456789012', '');
    assert.equal(res.channelTitle, 'Test Kanalı');
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].videoId, 'abcDEF12345');
    assert.equal(res.items[0].durationText, '14:20');
    assert.equal(res.continuation, 'NEXT_TOKEN_123');
  });

  it('parses channel playlists from lockupViewModel', () => {
    const sample = {
      contents: [
        {
          lockupViewModel: {
            contentId: 'PL_TEST_123',
            contentType: 'LOCKUP_CONTENT_TYPE_PLAYLIST',
            contentImage: {
              thumbnailViewModel: { image: { sources: [{ url: 'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg' }] } },
              overlays: [{ thumbnailBadgeViewModel: { text: '18 video' } }],
            },
            metadata: { lockupMetadataViewModel: { title: { content: 'TYT Tarih Kampı' } } },
          },
        },
      ],
    };

    const res = parsePlaylistsFromData(sample, 'UC1234567890123456789012', 'Kanal');
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].playlistId, 'PL_TEST_123');
    assert.equal(res.items[0].videoCountText, '18 video');
  });
});

describe('AI client cache key', () => {
  it('builds deterministic key only for first-turn prompts', () => {
    const k1 = buildClientCacheKey({ prompt: '  Türev nedir? ', subject: 'Matematik' });
    const k2 = buildClientCacheKey({ prompt: 'türev nedir?', subject: 'Matematik' });
    assert.equal(k1, k2);
    assert.equal(buildClientCacheKey({
      prompt: 'Devam et',
      history: [{ role: 'user', content: 'Önceki' }],
    }), null);
  });
});
