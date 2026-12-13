import { escapeHtml } from '../../shared/escape.ts';
import type { YoutubeChannelMeta, YoutubePlaylistItem, YoutubeVideoItem } from './youtube-store.ts';

export type YoutubeChannelTab = 'videos' | 'playlists';

export interface YoutubeViewState {
  readonly isOwner: boolean;
  readonly channels: readonly string[];
  readonly savedVideos: readonly YoutubeVideoItem[];
  readonly channelsMeta: readonly YoutubeChannelMeta[];
  readonly videos: readonly YoutubeVideoItem[];
  readonly playlists: readonly YoutubePlaylistItem[];
  readonly activeChannelId: string | null;
  readonly activeChannelTitle: string;
  readonly activeTab: YoutubeChannelTab;
  readonly activePlaylistId: string | null;
  readonly activePlaylistTitle: string;
  readonly query: string;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly hasMore: boolean;
  readonly error: string;
  readonly statusMessage: string;
  readonly playingId: string | null;
  readonly watchedIds?: ReadonlySet<string>;
  readonly addOpen: boolean;
}

const YT_ICONS = {
  plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  prev: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>',
  next: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>',
  bookmark: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>',
  bookmarkFilled: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>',
  pip: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2"/></svg>',
  sparkles: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
  link: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/></svg>',
  ext: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  close: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
} as const;

function formatRelDate(v: YoutubeVideoItem): string {
  if (v.publishedText) return v.publishedText;
  if (!v.publishedAt) return '';
  const hrs = Math.floor(Math.max(0, Date.now() - v.publishedAt) / 3_600_000);
  if (hrs < 1) return 'az önce';
  if (hrs < 24) return `${hrs} sa önce`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} gün önce`;
  return `${Math.floor(days / 30)} ay önce`;
}

function renderVideoCard(v: YoutubeVideoItem, playingId: string | null, compact = false, watched = false): string {
  const rel = formatRelDate(v);
  const subParts = [v.channelTitle, v.viewsText, rel].filter(Boolean);
  const durBadge = v.durationText ? `<span class="yt-badge">${escapeHtml(v.durationText)}</span>` : '';
  const watchedBadge = watched ? `<span class="yt-badge" style="left:6px;right:auto;background:var(--brand-accent);">✓</span>` : '';
  return `<button type="button" class="yt-card ${compact ? 'yt-card-rail' : ''} ${playingId === v.videoId ? 'is-playing' : ''}" data-action="yt-play-video" data-video-id="${escapeHtml(v.videoId)}">
    <div class="yt-thumb"><img src="${escapeHtml(v.thumbnailUrl)}" alt="" loading="lazy">${watchedBadge}${durBadge}</div>
    <div class="yt-card-body">
      <strong class="yt-card-title">${escapeHtml(v.title)}</strong>
      <span class="yt-card-sub">${escapeHtml(subParts.join(' · '))}</span>
    </div>
  </button>`;
}

function renderPlaylistCard(p: YoutubePlaylistItem): string {
  return `<button type="button" class="yt-card yt-playlist-card" data-action="yt-open-playlist" data-playlist-id="${escapeHtml(p.playlistId)}" data-playlist-title="${escapeHtml(p.title)}">
    <div class="yt-thumb">
      ${p.thumbnailUrl ? `<img src="${escapeHtml(p.thumbnailUrl)}" alt="" loading="lazy">` : ''}
      <span class="yt-badge is-playlist">${escapeHtml(p.videoCountText)}</span>
    </div>
    <div class="yt-card-body">
      <strong class="yt-card-title">${escapeHtml(p.title)}</strong>
      <span class="yt-card-sub">Oynatma listesi · ${escapeHtml(p.videoCountText)}</span>
    </div>
  </button>`;
}

function renderSavedRail(savedVideos: readonly YoutubeVideoItem[], playingId: string | null, watchedIds?: ReadonlySet<string>): string {
  if (savedVideos.length === 0) return '';
  return `<section class="yt-channel-row">
    <div class="yt-channel-head" style="cursor:default;"><span>★ Kaydedilen Videolar</span><span class="yt-channel-more">${savedVideos.length}</span></div>
    <div class="yt-rail">${savedVideos.map((v) => renderVideoCard(v, playingId, true, Boolean(watchedIds?.has(v.videoId)))).join('')}</div>
  </section>`;
}

function renderChannelRails(videos: readonly YoutubeVideoItem[], playingId: string | null, watchedIds?: ReadonlySet<string>): string {
  const byChannel = new Map<string, { title: string; items: YoutubeVideoItem[] }>();
  for (const v of videos) {
    const group = byChannel.get(v.channelId) ?? { title: v.channelTitle, items: [] };
    group.items.push(v);
    byChannel.set(v.channelId, group);
  }
  return Array.from(byChannel.entries()).map(([cid, group]) => `
    <section class="yt-channel-row">
      <button type="button" class="yt-channel-head" data-action="yt-open-channel" data-channel-id="${escapeHtml(cid)}" data-channel-title="${escapeHtml(group.title)}">
        <span>${escapeHtml(group.title)}</span>
        <span class="yt-channel-more">Tümü</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      <div class="yt-rail">${group.items.map((v) => renderVideoCard(v, playingId, true, Boolean(watchedIds?.has(v.videoId)))).join('')}</div>
    </section>
  `).join('');
}

function renderPlayer(st: YoutubeViewState): string {
  if (!st.playingId) return '';
  const idx = st.videos.findIndex((v) => v.videoId === st.playingId);
  const playing = idx >= 0
    ? st.videos[idx]
    : st.savedVideos.find((v) => v.videoId === st.playingId) ?? null;
  if (!playing) return '';
  const isSaved = st.savedVideos.some((v) => v.videoId === playing.videoId);
  const hasPrev = idx > 0;
  const hasNext = idx >= 0 && idx < st.videos.length - 1;
  const prevId = hasPrev ? st.videos[idx - 1].videoId : '';
  const nextId = hasNext ? st.videos[idx + 1].videoId : '';
  const rel = formatRelDate(playing);
  const ytHref = `https://www.youtube.com/watch?v=${encodeURIComponent(playing.videoId)}`;

  return `<section class="yt-player-card">
    <div class="yt-player-frame">
      <iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.videoId)}?autoplay=1&rel=0&playsinline=1&modestbranding=1&iv_load_policy=3" title="${escapeHtml(playing.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
    </div>
    <div class="yt-player-meta">
      <div class="yt-player-info">
        <h3>${escapeHtml(playing.title)}</h3>
        <div class="yt-player-subrow">
          <button type="button" class="yt-player-channel" data-action="yt-open-channel" data-channel-id="${escapeHtml(playing.channelId)}" data-channel-title="${escapeHtml(playing.channelTitle)}">${escapeHtml(playing.channelTitle)}</button>
          ${rel ? `<span>· ${escapeHtml(rel)}</span>` : ''}
        </div>
      </div>
      <div class="yt-player-actions">
        ${hasPrev ? `<button type="button" class="yt-pill-btn" data-action="yt-play-video" data-video-id="${escapeHtml(prevId)}" title="Önceki video" aria-label="Önceki video">${YT_ICONS.prev}</button>` : ''}
        ${hasNext ? `<button type="button" class="yt-pill-btn" data-action="yt-play-video" data-video-id="${escapeHtml(nextId)}" title="Sonraki video" aria-label="Sonraki video">${YT_ICONS.next}</button>` : ''}
        <button type="button" class="yt-pill-btn ${isSaved ? 'is-saved' : ''}" data-action="yt-toggle-save" data-video-id="${escapeHtml(playing.videoId)}" title="${isSaved ? 'Kayıttan çıkar' : 'Videoyu kaydet'}" aria-label="${isSaved ? 'Kayıttan çıkar' : 'Videoyu kaydet'}">${isSaved ? YT_ICONS.bookmarkFilled : YT_ICONS.bookmark}</button>
        <button type="button" class="yt-pill-btn" data-action="yt-float-player" data-video-id="${escapeHtml(playing.videoId)}" title="Yüzen pencerede izle" aria-label="Yüzen pencerede izle">${YT_ICONS.pip}</button>
        <button type="button" class="yt-pill-btn" data-action="open-ai-assistant" data-prompt="${escapeHtml(`"${playing.title}" ders videosunun konusunu 5 maddede özetle`)}" title="Yapay Zeka ile özetle" aria-label="Yapay Zeka ile özetle">${YT_ICONS.sparkles}</button>
        <button type="button" class="yt-pill-btn" data-action="yt-copy-link" data-url="${escapeHtml(ytHref)}" title="Linki kopyala" aria-label="Linki kopyala">${YT_ICONS.link}</button>
        <a class="yt-pill-btn" href="${ytHref}" target="_blank" rel="noopener noreferrer" title="YouTube'da aç" aria-label="YouTube'da aç">${YT_ICONS.ext}</a>
        <button type="button" class="yt-icon-btn" data-action="yt-close-player" aria-label="Oynatıcıyı kapat" title="Oynatıcıyı kapat">${YT_ICONS.close}</button>
      </div>
    </div>
  </section>`;
}

export function renderYoutubeFeedHtml(st: YoutubeViewState): string {
  const isHome = !st.activeChannelId && !st.activePlaylistId;
  const ownerAddBtn = st.isOwner && isHome
    ? `<button type="button" class="yt-add-toggle ${st.addOpen ? 'is-active' : ''}" data-action="yt-toggle-add" title="Kanal ekle / yönet" aria-label="Kanal ekle / yönet">${YT_ICONS.plus}</button>`
    : '';

  const labelMap = new Map(st.channelsMeta.map((m) => [m.input, m.title]));
  const channelChips = st.channels.map((ch) => {
    const label = labelMap.get(ch) || ch;
    return `<span class="yt-channel-chip" title="${escapeHtml(ch)}"><span>${escapeHtml(label)}</span><button type="button" data-action="yt-remove-channel" data-channel="${escapeHtml(ch)}" aria-label="Kanalı kaldır">×</button></span>`;
  }).join('');

  const addPanelHtml = st.isOwner && st.addOpen && isHome
    ? `<div class="yt-add-panel">
        <div class="yt-add-row">
          <input id="ytChannelInput" type="text" placeholder="YouTube kanal linki veya @kanal..." autocomplete="off" aria-label="YouTube kanal linki">
          <button type="button" class="yt-add-submit" data-action="yt-add-channel">Ekle</button>
        </div>
        ${st.statusMessage ? `<p class="yt-status-msg">${escapeHtml(st.statusMessage)}</p>` : ''}
        ${channelChips ? `<div class="yt-channel-chips">${channelChips}</div>` : ''}
      </div>`
    : '';

  const tabsHtml = st.activeChannelId && !st.activePlaylistId && !st.query.trim()
    ? `<div class="yt-tabs" role="tablist" aria-label="Kanal sekmeleri">
        <button type="button" class="yt-tab ${st.activeTab === 'videos' ? 'is-active' : ''}" data-action="yt-switch-tab" data-tab="videos" role="tab" aria-selected="${st.activeTab === 'videos'}">Videolar</button>
        <button type="button" class="yt-tab ${st.activeTab === 'playlists' ? 'is-active' : ''}" data-action="yt-switch-tab" data-tab="playlists" role="tab" aria-selected="${st.activeTab === 'playlists'}">Oynatma Listeleri</button>
      </div>`
    : '';

  let bodyHtml = '';
  const showPlaylists = Boolean(st.activeChannelId && !st.activePlaylistId && st.activeTab === 'playlists' && !st.query.trim());

  if (st.loading && (showPlaylists ? st.playlists.length === 0 : st.videos.length === 0)) {
    bodyHtml = `<p class="yt-empty">${showPlaylists ? 'Oynatma listeleri yükleniyor...' : 'Videolar yükleniyor...'}</p>`;
  } else if (st.error) {
    bodyHtml = `<p class="yt-empty is-error">${escapeHtml(st.error)}</p>`;
  } else if (isHome && st.channels.length === 0) {
    bodyHtml = `<p class="yt-empty">${st.isOwner ? 'Henüz kanal eklenmedi. Üstten "+ Kanal" ile YouTube kanal linki ekle.' : 'Kurucu henüz YouTube kanalı eklemedi.'}</p>`;
  } else if (showPlaylists) {
    bodyHtml = st.playlists.length === 0
      ? `<p class="yt-empty">Bu kanalda oynatma listesi bulunamadı.</p>`
      : `<div class="yt-grid">${st.playlists.map(renderPlaylistCard).join('')}</div>`;
  } else if (st.videos.length === 0) {
    bodyHtml = `<p class="yt-empty">Aramana uygun video bulunamadı.</p>`;
  } else if (st.activeChannelId || st.activePlaylistId || st.query.trim()) {
    bodyHtml = `<div class="yt-grid">${st.videos.map((v) => renderVideoCard(v, st.playingId, false, Boolean(st.watchedIds?.has(v.videoId)))).join('')}</div>`;
  } else {
    bodyHtml = renderSavedRail(st.savedVideos, st.playingId, st.watchedIds)
      + renderChannelRails(st.videos, st.playingId, st.watchedIds);
  }

  const loadMoreHtml = st.hasMore && !st.loading && !st.query.trim() && (st.activeChannelId || st.activePlaylistId)
    ? `<div class="yt-more-wrap"><button type="button" class="yt-more-btn" data-action="yt-load-more" ${st.loadingMore ? 'disabled' : ''}>${st.loadingMore ? 'Yükleniyor...' : 'Daha fazla yükle'}</button></div>`
    : '';

  const backAction = st.playingId
    ? 'yt-close-player'
    : st.activePlaylistId
      ? 'yt-close-playlist'
      : st.activeChannelId
        ? 'yt-close-channel'
        : st.query.trim()
          ? 'yt-clear-query'
          : 'close-youtube-feed';
  const titleText = st.activePlaylistId
    ? st.activePlaylistTitle
    : st.activeChannelId
      ? st.activeChannelTitle
      : 'YouTube';
  const searchPlaceholder = st.activePlaylistId
    ? `${st.activePlaylistTitle} içinde ara...`
    : st.activeChannelId
      ? `${st.activeChannelTitle} tüm videolarında ara (Enter)...`
      : 'Video veya kanal ara...';

  return `<div class="yt-container">
    <header class="yt-topbar">
      <button type="button" class="yt-back-btn" data-action="${backAction}" aria-label="Geri"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
      <h1 class="yt-title">${escapeHtml(titleText)}</h1>
      ${ownerAddBtn}
    </header>
    <div class="yt-search-wrap">
      <input id="ytSearchInput" type="search" value="${escapeHtml(st.query)}" placeholder="${escapeHtml(searchPlaceholder)}" autocomplete="off" aria-label="Video ara">
    </div>
    ${addPanelHtml}
    ${tabsHtml}
    ${renderPlayer(st)}
    ${bodyHtml}
    ${loadMoreHtml}
  </div>`;
}
