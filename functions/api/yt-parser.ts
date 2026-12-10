export interface YtVideoItem {
  videoId: string;
  title: string;
  channelTitle: string;
  channelId: string;
  thumbnailUrl: string;
  publishedAt: number;
  publishedText?: string;
  durationText?: string;
  viewsText?: string;
}

export interface YtPlaylistItem {
  playlistId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  thumbnailUrl: string;
  videoCountText: string;
}

export interface YtPageResult<T> {
  items: T[];
  continuation: string | null;
  channelTitle?: string;
}

type JsonRec = Record<string, unknown>;

function asRec(v: unknown): JsonRec | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as JsonRec) : null;
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function readStr(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function readText(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  const rec = asRec(v);
  if (!rec) return '';
  if (typeof rec.content === 'string') return rec.content.trim();
  if (typeof rec.simpleText === 'string') return rec.simpleText.trim();
  if (Array.isArray(rec.runs)) {
    return rec.runs.map((r) => readStr(asRec(r)?.text)).join('').trim();
  }
  return '';
}

function walkByKey(root: unknown, targetKey: string, out: JsonRec[] = []): JsonRec[] {
  if (!root || typeof root !== 'object') return out;
  if (Array.isArray(root)) {
    for (const item of root) walkByKey(item, targetKey, out);
    return out;
  }
  const rec = root as JsonRec;
  const hit = asRec(rec[targetKey]);
  if (hit) out.push(hit);
  for (const val of Object.values(rec)) {
    if (val && typeof val === 'object') walkByKey(val, targetKey, out);
  }
  return out;
}

export function extractYtInitialData(html: string): JsonRec | null {
  const m = html.match(/var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return null;
  try {
    return asRec(JSON.parse(m[1]));
  } catch {
    return null;
  }
}

export function extractInnertubeApiKey(html: string): string | null {
  const m = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  return m ? m[1] : null;
}

export function extractChannelTitle(data: JsonRec): string {
  const meta = asRec(asRec(data.metadata)?.channelMetadataRenderer);
  const direct = readStr(meta?.title);
  if (direct) return direct;
  const header = asRec(asRec(data.header)?.pageHeaderRenderer);
  return readStr(header?.pageTitle);
}

function extractBadgeText(node: unknown): string {
  const badges = walkByKey(node, 'thumbnailBadgeViewModel');
  for (const b of badges) {
    const t = readStr(b.text);
    if (t) return t;
  }
  return '';
}

function extractThumbUrl(node: unknown, fallbackVideoId?: string): string {
  const imgs = walkByKey(node, 'thumbnailViewModel');
  for (const tv of imgs) {
    const sources = asArr(asRec(tv.image)?.sources);
    const last = asRec(sources[sources.length - 1]);
    const url = readStr(last?.url);
    if (url) return url;
  }
  return fallbackVideoId ? `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg` : '';
}

function extractMetadataParts(lockup: JsonRec): string[] {
  const meta = asRec(asRec(lockup.metadata)?.lockupMetadataViewModel);
  const rows = asArr(asRec(asRec(meta?.metadata)?.contentMetadataViewModel)?.metadataRows);
  const parts: string[] = [];
  for (const row of rows) {
    for (const part of asArr(asRec(row)?.metadataParts)) {
      const txt = readText(asRec(part)?.text);
      if (txt) parts.push(txt);
    }
  }
  return parts;
}

function extractContinuation(root: unknown): string | null {
  const items = walkByKey(root, 'continuationItemRenderer');
  for (const item of items) {
    const cmd = asRec(asRec(item.continuationEndpoint)?.continuationCommand);
    const token = readStr(cmd?.token);
    if (token) return token;
  }
  return null;
}

function isShortDuration(durationText: string): boolean {
  return durationText.toLocaleLowerCase('tr-TR') === 'shorts';
}

export function parseVideosFromData(
  data: JsonRec,
  channelId: string,
  fallbackChannelTitle: string,
): YtPageResult<YtVideoItem> {
  const channelTitle = extractChannelTitle(data) || fallbackChannelTitle || 'YouTube';
  const seen = new Set<string>();
  const items: YtVideoItem[] = [];

  for (const lockup of walkByKey(data, 'lockupViewModel')) {
    const cType = readStr(lockup.contentType);
    if (cType && cType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
    const videoId = readStr(lockup.contentId);
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
    const meta = asRec(asRec(lockup.metadata)?.lockupMetadataViewModel);
    const title = readText(meta?.title);
    if (!title) continue;
    const durationText = extractBadgeText(lockup.contentImage);
    if (isShortDuration(durationText)) continue;
    const parts = extractMetadataParts(lockup);
    const viewsText = parts[0] || '';
    const publishedText = parts.length > 1 ? parts[parts.length - 1] : '';
    seen.add(videoId);
    items.push({
      videoId,
      title,
      channelTitle,
      channelId,
      thumbnailUrl: extractThumbUrl(lockup.contentImage, videoId),
      publishedAt: 0,
      publishedText,
      durationText,
      viewsText,
    });
  }

  for (const vr of [...walkByKey(data, 'videoRenderer'), ...walkByKey(data, 'playlistVideoRenderer')]) {
    const videoId = readStr(vr.videoId);
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
    const title = readText(vr.title);
    if (!title) continue;
    const durationText = readText(vr.lengthText);
    if (isShortDuration(durationText)) continue;
    const owner = readText(vr.ownerText) || readText(vr.shortBylineText) || channelTitle;
    const publishedText = readText(vr.publishedTimeText);
    const viewsText = readText(vr.shortViewCountText) || readText(vr.viewCountText);
    seen.add(videoId);
    items.push({
      videoId,
      title,
      channelTitle: owner,
      channelId,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt: 0,
      publishedText,
      durationText,
      viewsText,
    });
  }

  return { items, continuation: extractContinuation(data), channelTitle };
}

export function parsePlaylistsFromData(
  data: JsonRec,
  channelId: string,
  fallbackChannelTitle: string,
): YtPageResult<YtPlaylistItem> {
  const channelTitle = extractChannelTitle(data) || fallbackChannelTitle || 'YouTube';
  const seen = new Set<string>();
  const items: YtPlaylistItem[] = [];

  for (const lockup of walkByKey(data, 'lockupViewModel')) {
    const cType = readStr(lockup.contentType);
    if (cType && cType !== 'LOCKUP_CONTENT_TYPE_PLAYLIST') continue;
    const playlistId = readStr(lockup.contentId);
    if (!playlistId || seen.has(playlistId)) continue;
    const meta = asRec(asRec(lockup.metadata)?.lockupMetadataViewModel);
    const title = readText(meta?.title);
    if (!title) continue;
    const videoCountText = extractBadgeText(lockup.contentImage) || 'Liste';
    seen.add(playlistId);
    items.push({
      playlistId,
      title,
      channelId,
      channelTitle,
      thumbnailUrl: extractThumbUrl(lockup.contentImage),
      videoCountText,
    });
  }

  for (const pr of [...walkByKey(data, 'gridPlaylistRenderer'), ...walkByKey(data, 'playlistRenderer')]) {
    const playlistId = readStr(pr.playlistId);
    if (!playlistId || seen.has(playlistId)) continue;
    const title = readText(pr.title);
    if (!title) continue;
    const count = readText(pr.videoCountText) || readStr(pr.videoCount);
    const thumbs = asArr(asRec(asArr(pr.thumbnails)[0])?.thumbnails);
    const thumbUrl = readStr(asRec(thumbs[thumbs.length - 1])?.url);
    seen.add(playlistId);
    items.push({
      playlistId,
      title,
      channelId,
      channelTitle,
      thumbnailUrl: thumbUrl,
      videoCountText: count ? `${count} video` : 'Liste',
    });
  }

  return { items, continuation: extractContinuation(data), channelTitle };
}
