import { escapeHtml } from '../../shared/escape.ts';
import type { YoutubeVideoItem } from './youtube-store.ts';

export interface YoutubeViewState {
  readonly isOwner: boolean;
  readonly channels: readonly string[];
  readonly videos: readonly YoutubeVideoItem[];
  readonly activeChannelId: string | null;
  readonly activeChannelTitle: string;
  readonly query: string;
  readonly loading: boolean;
  readonly error: string;
  readonly playingId: string | null;
  readonly addOpen: boolean;
}

function formatRelDate(ts: number): string {
  if (!ts) return '';
  const hrs = Math.floor(Math.max(0, Date.now() - ts) / 3_600_000);
  if (hrs < 1) return 'az önce';
  if (hrs < 24) return `${hrs} sa önce`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} gün önce`;
  return `${Math.floor(days / 30)} ay önce`;
}

function renderVideoCard(v: YoutubeVideoItem, playingId: string | null, compact = false): string {
  return `<button type="button" class="yt-card ${compact ? 'yt-card-rail' : ''} ${playingId === v.videoId ? 'is-playing' : ''}" data-action="yt-play-video" data-video-id="${escapeHtml(v.videoId)}">
    <div class="yt-thumb"><img src="${escapeHtml(v.thumbnailUrl)}" alt="" loading="lazy"></div>
    <div class="yt-card-body">
      <strong class="yt-card-title">${escapeHtml(v.title)}</strong>
      <span class="yt-card-sub">${escapeHtml(v.channelTitle)}${v.publishedAt ? ` · ${formatRelDate(v.publishedAt)}` : ''}</span>
    </div>
  </button>`;
}

function renderChannelRails(videos: readonly YoutubeVideoItem[], playingId: string | null): string {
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
        <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      <div class="yt-rail">${group.items.map((v) => renderVideoCard(v, playingId, true)).join('')}</div>
    </section>
  `).join('');
}

export function renderYoutubeFeedHtml(st: YoutubeViewState): string {
  const playing = st.playingId ? st.videos.find((v) => v.videoId === st.playingId) ?? null : null;
  const playerHtml = playing
    ? `<section class="yt-player-card">
        <div class="yt-player-frame">
          <iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(playing.videoId)}?autoplay=1&rel=0" title="${escapeHtml(playing.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
        </div>
        <div class="yt-player-meta">
          <div class="yt-player-info">
            <h3>${escapeHtml(playing.title)}</h3>
            <p>${escapeHtml(playing.channelTitle)}${playing.publishedAt ? ` · ${formatRelDate(playing.publishedAt)}` : ''}</p>
          </div>
          <button type="button" class="yt-icon-btn" data-action="yt-close-player" aria-label="Oynatıcıyı kapat">×</button>
        </div>
      </section>`
    : '';

  const ownerAddBtn = st.isOwner && !st.activeChannelId
    ? `<button type="button" class="yt-add-toggle ${st.addOpen ? 'is-active' : ''}" data-action="yt-toggle-add">+ Kanal</button>`
    : '';

  const channelChips = st.channels.map((ch) =>
    `<span class="yt-channel-chip"><span>${escapeHtml(ch)}</span><button type="button" data-action="yt-remove-channel" data-channel="${escapeHtml(ch)}" aria-label="Kanalı kaldır">×</button></span>`,
  ).join('');

  const addPanelHtml = st.isOwner && st.addOpen && !st.activeChannelId
    ? `<div class="yt-add-panel">
        <div class="yt-add-row">
          <input id="ytChannelInput" type="text" placeholder="YouTube kanal linki veya @kanal..." autocomplete="off" aria-label="YouTube kanal linki">
          <button type="button" class="yt-add-submit" data-action="yt-add-channel">Ekle</button>
        </div>
        ${channelChips ? `<div class="yt-channel-chips">${channelChips}</div>` : ''}
      </div>`
    : '';

  let bodyHtml = '';
  if (st.loading && st.videos.length === 0) {
    bodyHtml = `<p class="yt-empty">Videolar yükleniyor...</p>`;
  } else if (st.error) {
    bodyHtml = `<p class="yt-empty is-error">${escapeHtml(st.error)}</p>`;
  } else if (st.channels.length === 0) {
    bodyHtml = `<p class="yt-empty">${st.isOwner ? 'Henüz kanal eklenmedi. Üstten "+ Kanal" ile YouTube kanal linki ekle.' : 'Kurucu henüz YouTube kanalı eklemedi.'}</p>`;
  } else if (st.videos.length === 0) {
    bodyHtml = `<p class="yt-empty">Aramana uygun uzun video bulunamadı.</p>`;
  } else if (st.activeChannelId || st.query.trim()) {
    bodyHtml = `<div class="yt-grid">${st.videos.map((v) => renderVideoCard(v, st.playingId, false)).join('')}</div>`;
  } else {
    bodyHtml = renderChannelRails(st.videos, st.playingId);
  }

  const backAction = st.activeChannelId ? 'yt-close-channel' : 'close-youtube-feed';
  const titleText = st.activeChannelId ? st.activeChannelTitle : 'YouTube';
  const searchPlaceholder = st.activeChannelId ? `${st.activeChannelTitle} içinde ara...` : 'Video veya kanal ara...';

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
    ${playerHtml}
    ${bodyHtml}
  </div>`;
}
