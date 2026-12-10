import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { getSupabaseConfig } from '../../data/supabase-client.ts';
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
  const cfg = getSupabaseConfig();
  if (!cfg) return { ok: false, data: null };
  const session = await ensureFreshSession();
  if (!session?.accessToken) return { ok: false, data: null };
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/${fnName}`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) return { ok: false, data: null };
    const data: unknown = await res.json();
    return { ok: true, data: isStringArray(data) ? data : [] };
  } catch {
    return { ok: false, data: null };
  }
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
  if (channels.length === 0) return { videos: [], channelsMeta: [] };
  const params = new URLSearchParams({ channels: channels.join(',') });
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Videolar yüklenemedi.');
  const data = (await res.json()) as {
    videos?: YoutubeVideoItem[];
    channelsMeta?: YoutubeChannelMeta[];
  };
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    channelsMeta: Array.isArray(data.channelsMeta) ? data.channelsMeta : [],
  };
}

export async function fetchChannelVideos(channelId: string, channelTitle: string): Promise<{
  videos: YoutubeVideoItem[];
  continuation: string | null;
}> {
  const params = new URLSearchParams({ channelId, channelTitle, tab: 'videos' });
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Kanal videoları yüklenemedi.');
  const data = (await res.json()) as { videos?: YoutubeVideoItem[]; continuation?: string | null };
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
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Oynatma listeleri yüklenemedi.');
  const data = (await res.json()) as { playlists?: YoutubePlaylistItem[]; continuation?: string | null };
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
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Liste videoları yüklenemedi.');
  const data = (await res.json()) as { videos?: YoutubeVideoItem[]; continuation?: string | null };
  return {
    videos: Array.isArray(data.videos) ? data.videos : [],
    continuation: data.continuation ?? null,
  };
}

export async function searchChannelVideos(channelId: string, channelTitle: string, q: string): Promise<YoutubeVideoItem[]> {
  const params = new URLSearchParams({ channelId, channelTitle, tab: 'search', q });
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Arama yapılamadı.');
  const data = (await res.json()) as { videos?: YoutubeVideoItem[] };
  return Array.isArray(data.videos) ? data.videos : [];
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
  const res = await fetch(`/api/org-videos?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) return { videos: [], playlists: [], continuation: null };
  const data = (await res.json()) as {
    videos?: YoutubeVideoItem[];
    playlists?: YoutubePlaylistItem[];
    continuation?: string | null;
  };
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
