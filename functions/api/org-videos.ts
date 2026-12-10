interface VideoItem {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  publishedAt: number;
}

const YT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
  Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+667',
};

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

async function resolveChannelId(raw: string): Promise<string | null> {
  const direct = extractChannelIdFromInput(raw);
  if (direct) return direct;
  let urlStr = raw.trim();
  if (urlStr.startsWith('@')) urlStr = `https://www.youtube.com/${urlStr}`;
  else if (!/^https?:\/\//i.test(urlStr)) urlStr = `https://www.youtube.com/${urlStr.replace(/^\/+/, '')}`;
  try {
    const res = await fetch(urlStr, { headers: YT_HEADERS, redirect: 'follow' });
    if (!res.ok) return null;
    const html = await res.text();
    const idMatch = html.match(/"channelId":"(UC[a-zA-Z0-9_-]{22})"/)
      || html.match(/<meta\s+itemprop="identifier"\s+content="(UC[a-zA-Z0-9_-]{22})"/i)
      || html.match(/feeds\/videos\.xml\?channel_id=(UC[a-zA-Z0-9_-]{22})/);
    return idMatch ? idMatch[1] : null;
  } catch {
    return null;
  }
}

async function fetchChannelRss(channelId: string): Promise<VideoItem[]> {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, {
      headers: { 'User-Agent': YT_HEADERS['User-Agent'] },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    const items: VideoItem[] = [];
    for (const entry of entries) {
      const idM = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
      const titleM = entry.match(/<title>([\s\S]*?)<\/title>/);
      const authorM = entry.match(/<author>\s*<name>([\s\S]*?)<\/name>/);
      const pubM = entry.match(/<published>([^<]+)<\/published>/);
      const linkM = entry.match(/<link[^>]+href="([^"]+)"/);
      if (!idM || !titleM) continue;
      // Shorts bağlantılarını uzun video akışından ele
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

export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const url = new URL(context.request.url);
  const rawList = (url.searchParams.get('channels') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  if (rawList.length === 0) {
    return new Response(JSON.stringify({ videos: [], channels: [] }), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const resolvedIds = (await Promise.all(rawList.map(resolveChannelId))).filter((id): id is string => Boolean(id));
  const uniqueIds = Array.from(new Set(resolvedIds));
  const lists = await Promise.all(uniqueIds.map(fetchChannelRss));
  const videos = lists
    .flat()
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, 60);

  return new Response(JSON.stringify({ videos, channels: uniqueIds }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
