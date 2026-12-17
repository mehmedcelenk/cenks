import { checkIcon, closeIcon } from '../../shared/control-icons.ts';
import { Bookmark, ChevronLeft, ChevronRight, ExternalLink, Link, PictureInPicture2, Plus, Sparkles, X } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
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
  plus: lucideIcon(Plus, 16),
  prev: lucideIcon(ChevronLeft, 15),
  next: lucideIcon(ChevronRight, 15),
  bookmark: lucideIcon(Bookmark, 15),
  bookmarkFilled: lucideIcon(Bookmark, 15, "filled"),
  pip: lucideIcon(PictureInPicture2, 15),
  sparkles: lucideIcon(Sparkles, 15),
  link: lucideIcon(Link, 15),
  ext: lucideIcon(ExternalLink, 15),
  close: lucideIcon(X, 16),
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
  const watchedBadge = watched ? `<span class="yt-badge" style="left:6px;right:auto;background:var(--brand-accent);">${checkIcon}</span>` : '';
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
        ${lucideIcon(ChevronRight, 16)}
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
    return `<span class="yt-channel-chip" title="${escapeHtml(ch)}"><span>${escapeHtml(label)}</span><button type="button" data-action="yt-remove-channel" data-channel="${escapeHtml(ch)}" aria-label="Kanalı kaldır">${closeIcon}</button></span>`;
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

  if (st.query.trim() && !st.activePlaylistId && (st.playlists.length || st.videos.length)) {
    const lists = st.playlists.length
      ? `<h2 class="yt-results-heading">Oynatma listeleri (${st.playlists.length})</h2><div class="yt-grid">${st.playlists.map(renderPlaylistCard).join('')}</div>`
      : '';
    const videos = st.videos.length
      ? `<h2 class="yt-results-heading">Videolar (${st.videos.length})</h2><div class="yt-grid">${st.videos.map(v => renderVideoCard(v, st.playingId, false, Boolean(st.watchedIds?.has(v.videoId)))).join('')}</div>`
      : '';
    bodyHtml = lists + videos + (st.loading ? '<p class="yt-empty" role="status">Aranıyor…</p>' : '');
  } else if (st.loading && (showPlaylists ? st.playlists.length === 0 : st.videos.length === 0)) {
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

  const loadMoreHtml = st.hasMore && !st.loading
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
      : 'Tüm kanallarda video veya liste ara...';

  return `<div class="yt-container">
    <header class="yt-topbar">
      <button type="button" class="yt-back-btn" data-action="${backAction}" aria-label="Geri">${lucideIcon(ChevronLeft, 16)}</button>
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
