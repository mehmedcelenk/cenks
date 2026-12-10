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
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

export function getSavedYoutubeChannels(): string[] {
  return readJson(StorageKeys.YOUTUBE_CHANNELS, isStringArray, []);
}

function writeLocalChannels(list: string[]): void {
  writeJson(StorageKeys.YOUTUBE_CHANNELS, list);
}

async function callOrgChannelsRpc(fnName: string, body?: Record<string, unknown>): Promise<string[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const session = await ensureFreshSession();
  if (!session?.accessToken) return null;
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
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return isStringArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function loadOrgYoutubeChannels(): Promise<string[]> {
  const remote = await callOrgChannelsRpc('get_my_org_video_channels');
  if (remote) {
    writeLocalChannels(remote);
    return remote;
  }
  return getSavedYoutubeChannels();
}

export async function addSavedYoutubeChannel(raw: string): Promise<string[]> {
  const clean = raw.trim();
  const list = getSavedYoutubeChannels();
  if (!clean || list.includes(clean)) return list;
  const next = [...list, clean];
  writeLocalChannels(next);
  await callOrgChannelsRpc('set_my_org_video_channels', { p_channels: next });
  return next;
}

export async function removeSavedYoutubeChannel(target: string): Promise<string[]> {
  const next = getSavedYoutubeChannels().filter((item) => item !== target);
  writeLocalChannels(next);
  await callOrgChannelsRpc('set_my_org_video_channels', { p_channels: next });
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
