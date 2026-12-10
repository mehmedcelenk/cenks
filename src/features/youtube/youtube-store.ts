import { readJson, writeJson } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

export interface YoutubeVideoItem {
  readonly videoId: string;
  readonly title: string;
  readonly channelTitle: string;
  readonly channelId: string;
  readonly thumbnailUrl: string;
  readonly publishedAt: number;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

export function getSavedYoutubeChannels(): string[] {
  return readJson(StorageKeys.YOUTUBE_CHANNELS, isStringArray, []);
}

export function addSavedYoutubeChannel(raw: string): string[] {
  const clean = raw.trim();
  if (!clean) return getSavedYoutubeChannels();
  const list = getSavedYoutubeChannels();
  if (!list.includes(clean)) {
    const next = [...list, clean];
    writeJson(StorageKeys.YOUTUBE_CHANNELS, next);
    return next;
  }
  return list;
}

export function removeSavedYoutubeChannel(target: string): string[] {
  const next = getSavedYoutubeChannels().filter((item) => item !== target);
  writeJson(StorageKeys.YOUTUBE_CHANNELS, next);
  return next;
}

export async function fetchYoutubeFeedVideos(channels: readonly string[]): Promise<YoutubeVideoItem[]> {
  if (channels.length === 0) return [];
  const params = new URLSearchParams({ channels: channels.join(',') });
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Videolar yüklenemedi.');
  const data = (await res.json()) as { videos?: YoutubeVideoItem[] };
  return Array.isArray(data.videos) ? data.videos : [];
}

export function filterYoutubeVideos(videos: readonly YoutubeVideoItem[], query: string): YoutubeVideoItem[] {
  const q = query.trim().toLocaleLowerCase('tr-TR');
  if (!q) return [...videos];
  return videos.filter((v) =>
    v.title.toLocaleLowerCase('tr-TR').includes(q)
    || v.channelTitle.toLocaleLowerCase('tr-TR').includes(q),
  );
}
