import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { callOrgVideoChannelsRpc, fetchOrgVideosApi, fetchOrgVideosApiSafe } from '../../data/youtube-api.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';

export interface YoutubeVideoItem {
  readonly videoId: string;
  readonly title: string;
  readonly channelTitle: string;
  readonly channelId: string;
  readonly thumbnailUrl: string;
  readonly publishedAt: number;
  readonly publishedText?: string;
  readonly durationText?: string;
  readonly viewsText?: string;
}

export interface YoutubePlaylistItem {
  readonly playlistId: string;
  readonly title: string;
  readonly channelId: string;
  readonly channelTitle: string;
  readonly thumbnailUrl: string;
  readonly videoCountText: string;
}

export interface YoutubeChannelMeta {
  readonly input: string;
  readonly channelId: string;
  readonly title: string;
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

export function getSavedYoutubeChannels(): string[] {
  return readJson(StorageKeys.YOUTUBE_CHANNELS, isStringArray, []);
}

function isVideoArray(v: unknown): v is YoutubeVideoItem[] {
  return Array.isArray(v) && v.every((item) => item && typeof item === 'object' && typeof (item as YoutubeVideoItem).videoId === 'string');
}

export function getSavedYoutubeVideos(): YoutubeVideoItem[] {
  return readJson(StorageKeys.YOUTUBE_SAVED_VIDEOS, isVideoArray, []);
}

export function toggleSavedYoutubeVideo(video: YoutubeVideoItem): YoutubeVideoItem[] {
  const list = getSavedYoutubeVideos();
  const exists = list.some((v) => v.videoId === video.videoId);
  const next = exists ? list.filter((v) => v.videoId !== video.videoId) : [video, ...list].slice(0, 60);
  writeJson(StorageKeys.YOUTUBE_SAVED_VIDEOS, next);
  return next;
}

function writeLocalChannels(list: string[]): void {
  writeJson(StorageKeys.YOUTUBE_CHANNELS, list);
}

async function callOrgChannelsRpc(
  fnName: string,
  body?: Record<string, unknown>,
): Promise<{ ok: boolean; data: string[] | null }> {
  const session = await ensureFreshSession();
  if (!session?.accessToken) return { ok: false, data: null };
  return callOrgVideoChannelsRpc(session, fnName, body);
}

export async function loadOrgYoutubeChannels(): Promise<string[]> {
  const res = await callOrgChannelsRpc('get_my_org_video_channels');
  if (res.ok && res.data) {
    writeLocalChannels(res.data);
    return res.data;
  }
  return getSavedYoutubeChannels();
}

export async function addSavedYoutubeChannel(raw: string): Promise<{ channels: string[]; synced: boolean }> {
  const clean = raw.trim();
  const list = getSavedYoutubeChannels();
  if (!clean || list.includes(clean)) return { channels: list, synced: true };
  const next = [...list, clean];
  writeLocalChannels(next);
  const res = await callOrgChannelsRpc('set_my_org_video_channels', { p_channels: next });
  if (res.ok && res.data) {
    writeLocalChannels(res.data);
    return { channels: res.data, synced: true };
  }
  return { channels: next, synced: false };
}

export async function removeSavedYoutubeChannel(target: string): Promise<{ channels: string[]; synced: boolean }> {
  const next = getSavedYoutubeChannels().filter((item) => item !== target);
  writeLocalChannels(next);
  const res = await callOrgChannelsRpc('set_my_org_video_channels', { p_channels: next });
  if (res.ok && res.data) {
    writeLocalChannels(res.data);
    return { channels: res.data, synced: true };
  }
  return { channels: next, synced: false };
}

export async function fetchYoutubeFeed(channels: readonly string[]): Promise<{
  videos: YoutubeVideoItem[];
  channelsMeta: YoutubeChannelMeta[];
}> {
  const videos = new Map<string, YoutubeVideoItem>();
  const metadata = new Map<string, YoutubeChannelMeta>();
  // Sunucu bir istekte en fazla 12 kanal çözümler.
  for (let i = 0; i < channels.length; i += 12) {
    const params = new URLSearchParams({ channels: channels.slice(i, i + 12).join(',') });
    const data = await fetchOrgVideosApi<{ videos?: YoutubeVideoItem[]; channelsMeta?: YoutubeChannelMeta[] }>(
      params, 'Videolar yüklenemedi.',
    );
    for (const item of data.videos ?? []) videos.set(item.videoId, item);
    for (const channel of data.channelsMeta ?? []) metadata.set(channel.channelId, channel);
  }
  return { videos: [...videos.values()], channelsMeta: [...metadata.values()] };
}

export async function fetchChannelVideos(channelId: string, channelTitle: string): Promise<{
  videos: YoutubeVideoItem[];
  continuation: string | null;
}> {
  const params = new URLSearchParams({ channelId, channelTitle, tab: 'videos' });
  const data = await fetchOrgVideosApi<{ videos?: YoutubeVideoItem[]; continuation?: string | null }>(
    params,
    'Kanal videoları yüklenemedi.',
  );
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    continuation: data.continuation ?? null,
  };
}

export async function fetchChannelPlaylists(channelId: string, channelTitle: string): Promise<{
  playlists: YoutubePlaylistItem[];
  continuation: string | null;
}> {
  const params = new URLSearchParams({ channelId, channelTitle, tab: 'playlists' });
  const data = await fetchOrgVideosApi<{ playlists?: YoutubePlaylistItem[]; continuation?: string | null }>(
    params,
    'Oynatma listeleri yüklenemedi.',
  );
  return {
    playlists: Array.isArray(data.playlists) ? data.playlists : [],
    continuation: data.continuation ?? null,
  };
}

export async function fetchPlaylistVideos(playlistId: string, channelId: string, channelTitle: string): Promise<{
  videos: YoutubeVideoItem[];
  continuation: string | null;
}> {
  const params = new URLSearchParams({ playlistId, channelId, channelTitle });
  const data = await fetchOrgVideosApi<{ videos?: YoutubeVideoItem[]; continuation?: string | null }>(
    params,
    'Liste videoları yüklenemedi.',
  );
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    continuation: data.continuation ?? null,
  };
}

export interface SearchCursor { channelId: string; channelTitle: string; token?: string }

export async function searchChannelVideos(cursor: SearchCursor, q: string) {
  const { channelId, channelTitle, token } = cursor;
  const params = new URLSearchParams({ channelId, channelTitle });
  if (token) {
    params.set('kind', 'search');
    params.set('continuation', token);
  } else {
    params.set('tab', 'search');
    params.set('q', q);
  }
  return fetchOrgVideosApi<{
    videos: YoutubeVideoItem[];
    playlists?: YoutubePlaylistItem[];
    continuation?: string | null;
  }>(params, 'Arama yapılamadı.');
}

export async function fetchYoutubeContinuation(
  continuation: string,
  kind: 'videos' | 'playlists',
  channelId: string,
  channelTitle: string,
): Promise<{
  videos: YoutubeVideoItem[];
  playlists: YoutubePlaylistItem[];
  continuation: string | null;
}> {
  const params = new URLSearchParams({ continuation, kind, channelId, channelTitle });
  const data = await fetchOrgVideosApiSafe<{
    videos?: YoutubeVideoItem[];
    playlists?: YoutubePlaylistItem[];
    continuation?: string | null;
  }>(params, {});
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    playlists: Array.isArray(data.playlists) ? data.playlists : [],
    continuation: data.continuation ?? null,
  };
}

export function filterYoutubeVideos(
  videos: readonly YoutubeVideoItem[],
  query: string,
  channelId: string | null = null,
): YoutubeVideoItem[] {
  const scoped = channelId ? videos.filter((v) => v.channelId === channelId) : videos;
  const q = query.trim().toLocaleLowerCase('tr-TR');
  if (!q) return [...scoped];
  return scoped.filter((v) =>
    v.title.toLocaleLowerCase('tr-TR').includes(q)
    || v.channelTitle.toLocaleLowerCase('tr-TR').includes(q),
  );
}
