import {
  extractChannelTitle,
  extractYtInitialData,
  parsePlaylistsFromData,
  parseVideosFromData,
  type YtVideoItem,
} from './yt-parser.ts';

interface ResolvedChannel {
  input: string;
  channelId: string;
  title: string;
}

const YT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
  Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+667',
};

function jsonResponse(payload: unknown, maxAge = 300, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
    },
  });
}

function decodeXml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractChannelIdFromInput(raw: string): string | null {
  const clean = raw.trim();
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(clean)) return clean;
  const m = clean.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{22})/i);
  return m ? m[1] : null;
}

async function fetchYtHtml(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: YT_HEADERS, redirect: 'follow' });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

async function resolveChannel(raw: string): Promise<ResolvedChannel | null> {
  const direct = extractChannelIdFromInput(raw);
  let urlStr = raw.trim();
  if (direct) urlStr = `https://www.youtube.com/channel/${direct}`;
  else if (urlStr.startsWith('@')) urlStr = `https://www.youtube.com/${urlStr}`;
  else if (!/^https?:\/\//i.test(urlStr)) urlStr = `https://www.youtube.com/${urlStr.replace(/^\/+/, '')}`;

  const html = await fetchYtHtml(urlStr);
  if (!html) {
    return direct ? { input: raw, channelId: direct, title: raw } : null;
  }
  const idMatch = direct
    || html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/)?.[1]
    || html.match(/<meta\s+itemprop="identifier"\s+content="(UC[a-zA-Z0-9_-]{22})"/i)?.[1]
    || html.match(/feeds\/videos\.xml\?channel_id=(UC[a-zA-Z0-9_-]{22})/)?.[1];
  if (!idMatch) return null;
  const initial = extractYtInitialData(html);
  const title = (initial && extractChannelTitle(initial)) || raw;
  return { input: raw, channelId: idMatch, title };
}

async function fetchChannelRss(channelId: string): Promise<YtVideoItem[]> {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, {
      headers: { 'User-Agent': YT_HEADERS['User-Agent'] },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    const items: YtVideoItem[] = [];
    for (const entry of entries) {
      const idM = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      const titleM = entry.match(/<title>([\s\S]*?)<\/title>/);
      const authorM = entry.match(/<author>\s*<name>([\s\S]*?)<\/name>/);
      const pubM = entry.match(/<published>([^<]+)<\/published>/);
      const linkM = entry.match(/<link[^>]+href="([^"]+)"/);
      if (!idM || !titleM) continue;
      if (linkM && linkM[1].includes('/shorts/')) continue;
      const videoId = idM[1].trim();
      items.push({
        videoId,
        title: decodeXml(titleM[1].trim()),
        channelTitle: authorM ? decodeXml(authorM[1].trim()) : 'YouTube',
        channelId,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: pubM ? Date.parse(pubM[1]) || 0 : 0,
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchChannelVideosPage(channelId: string, fallbackTitle = ''): Promise<{
  videos: YtVideoItem[];
  continuation: string | null;
  channelTitle: string;
}> {
  const html = await fetchYtHtml(`https://www.youtube.com/channel/${encodeURIComponent(channelId)}/videos`);
  const data = html ? extractYtInitialData(html) : null;
  if (data) {
    const parsed = parseVideosFromData(data, channelId, fallbackTitle);
    if (parsed.items.length > 0) {
      return {
        videos: parsed.items,
        continuation: parsed.continuation,
        channelTitle: parsed.channelTitle || fallbackTitle,
      };
    }
  }
  const rss = await fetchChannelRss(channelId);
  return {
    videos: rss,
    continuation: null,
    channelTitle: rss[0]?.channelTitle || fallbackTitle || 'YouTube',
  };
}

async function fetchContinuation(
  token: string,
  kind: 'videos' | 'playlists' | 'search',
  channelId: string,
  channelTitle: string,
): Promise<Response> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: {
        ...YT_HEADERS,
        'Content-Type': 'application/json',
        Origin: 'https://www.youtube.com',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20260101.00.00',
            hl: 'tr',
            gl: 'TR',
          },
        },
        continuation: token,
      }),
    });
    if (!res.ok) return jsonResponse({ videos: [], playlists: [], continuation: null }, 0);
    const data = (await res.json()) as Record<string, unknown>;
    if (kind === 'playlists') {
      const parsed = parsePlaylistsFromData(data, channelId, channelTitle);
      return jsonResponse({ playlists: parsed.items, continuation: parsed.continuation }, 120);
    }
    const parsed = parseVideosFromData(data, channelId, channelTitle);
    if (kind === 'search') {
      const lists = parsePlaylistsFromData(data, channelId, channelTitle);
      return jsonResponse({ videos: parsed.items, playlists: lists.items, continuation: parsed.continuation }, 120);
    }
    return jsonResponse({ videos: parsed.items, continuation: parsed.continuation }, 120);
  } catch {
    return jsonResponse({ videos: [], playlists: [], continuation: null }, 0);
  }
}

export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const url = new URL(context.request.url);
  const continuation = url.searchParams.get('continuation')?.trim() || '';
  const channelIdParam = url.searchParams.get('channelId')?.trim() || '';
  const channelTitleParam = url.searchParams.get('channelTitle')?.trim() || '';
  const playlistIdParam = url.searchParams.get('playlistId')?.trim() || '';
  const tab = url.searchParams.get('tab')?.trim() || '';
  const query = url.searchParams.get('q')?.trim() || '';

  if (continuation) {
    const kind = url.searchParams.get('kind') === 'search' ? 'search' : url.searchParams.get('kind') === 'playlists' ? 'playlists' : 'videos';
    return fetchContinuation(continuation, kind, channelIdParam, channelTitleParam);
  }

  if (playlistIdParam) {
    const html = await fetchYtHtml(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistIdParam)}`);
    const data = html ? extractYtInitialData(html) : null;
    const parsed = data
      ? parseVideosFromData(data, channelIdParam, channelTitleParam)
      : { items: [], continuation: null, channelTitle: channelTitleParam };
    return jsonResponse({ videos: parsed.items, continuation: parsed.continuation }, 300);
  }

  if (channelIdParam && tab === 'playlists') {
    const html = await fetchYtHtml(`https://www.youtube.com/channel/${encodeURIComponent(channelIdParam)}/playlists`);
    const data = html ? extractYtInitialData(html) : null;
    const parsed = data
      ? parsePlaylistsFromData(data, channelIdParam, channelTitleParam)
      : { items: [], continuation: null, channelTitle: channelTitleParam };
    return jsonResponse({
      playlists: parsed.items,
      continuation: parsed.continuation,
      channelTitle: parsed.channelTitle,
    }, 300);
  }

  if (channelIdParam && tab === 'search' && query) {
    const searchUrl = `https://www.youtube.com/channel/${encodeURIComponent(channelIdParam)}/search?query=${encodeURIComponent(query)}`;
    const html = await fetchYtHtml(searchUrl);
    const data = html ? extractYtInitialData(html) : null;
    if (!data) return jsonResponse({ error: 'Arama yapılamadı' }, 0, 502);
    const parsed = parseVideosFromData(data, channelIdParam, channelTitleParam);
    const lists = parsePlaylistsFromData(data, channelIdParam, channelTitleParam);
    return jsonResponse({ videos: parsed.items, playlists: lists.items, continuation: parsed.continuation }, 120);
  }

  if (channelIdParam) {
    const page = await fetchChannelVideosPage(channelIdParam, channelTitleParam);
    return jsonResponse(page, 300);
  }

  const rawList = (url.searchParams.get('channels') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  if (rawList.length === 0) {
    return jsonResponse({ videos: [], channels: [], channelsMeta: [] }, 0);
  }

  const resolved = (await Promise.all(rawList.map(resolveChannel))).filter((c): c is ResolvedChannel => Boolean(c));
  const uniqueById = new Map<string, ResolvedChannel>();
  for (const ch of resolved) {
    if (!uniqueById.has(ch.channelId)) uniqueById.set(ch.channelId, ch);
  }
  const channelsMeta = Array.from(uniqueById.values());
  const pages = await Promise.all(channelsMeta.map((ch) => fetchChannelVideosPage(ch.channelId, ch.title)));
  const videos = pages.flatMap((p) => p.videos.slice(0, 15));

  return jsonResponse({
    videos,
    channels: channelsMeta.map((c) => c.channelId),
    channelsMeta,
  }, 300);
}
