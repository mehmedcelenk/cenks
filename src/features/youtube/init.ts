import { registerActions } from '../../app/actions.ts';
import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { onStateChange } from '../../app/state.ts';
import {
  buildYoutubeViewState,
  clearSearch,
  canManageChannels,
  handleAddChannel,
  handleLoadMore,
  handleRemoveChannel,
  handleToggleSaveVideo,
  loadActiveChannel,
  loadActivePlaylist,
  reloadFeed,
  runChannelSearch,
  ytState,
} from './youtube-controller.ts';
import { openFloatingYoutubePlayer } from './youtube-floating.ts';
import { CHECK_SVG } from '../../shared/icons.ts';
import { getSavedYoutubeVideos } from './youtube-store.ts';
import { renderYoutubeFeedHtml } from './youtube-view.ts';

let initialized = false;
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let pushedHistory = false;

function getOverlay(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el = document.getElementById('youtubeFeedScreen');
  if (!el && document.body) {
    el = document.createElement('section');
    el.id = 'youtubeFeedScreen';
    el.className = 'yt-screen';
    el.hidden = true;
    document.body.appendChild(el);
  }
  return el;
}

function render(): void {
  const el = getOverlay();
  if (!el) return;
  const activeElId = document.activeElement?.id || '';
  el.innerHTML = renderYoutubeFeedHtml(buildYoutubeViewState());

  const searchInput = el.querySelector<HTMLInputElement>('#ytSearchInput');
  searchInput?.addEventListener('input', () => {
    ytState.query = searchInput.value;
    el.scrollTop = 0;
    if (!ytState.activePlaylistId) {
      clearSearch();
      if (searchTimer) clearTimeout(searchTimer);
      if (!ytState.query.trim()) {
        render();
        return;
      }
      searchTimer = setTimeout(() => {
        if (!ytState.searchResults) void runChannelSearch(render);
      }, 420);
    }
    render();
  });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !ytState.activePlaylistId && ytState.query.trim()) {
      e.preventDefault();
      if (searchTimer) clearTimeout(searchTimer);
      void runChannelSearch(render);
    }
  });
  if (activeElId === 'ytSearchInput' && searchInput) {
    searchInput.focus();
    searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
  }
  const chInput = el.querySelector<HTMLInputElement>('#ytChannelInput');
  chInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleAddChannel(render);
    }
  });
}

export function openYoutubeFeed(): void {
  const el = getOverlay();
  if (!el) return;
  document.dispatchEvent(new CustomEvent('screen:transition'));
  dismissTransientOverlays();
  el.hidden = false;
  document.body.classList.add('yt-feed-active');
  if (typeof window !== 'undefined' && !pushedHistory) {
    window.history?.pushState?.({ ytFeed: true }, '');
    pushedHistory = true;
  }
  render();
  void reloadFeed(render, true);
}

export function closeYoutubeFeed(): void {
  const el = document.getElementById('youtubeFeedScreen');
  if (el) {
    el.hidden = true;
    el.innerHTML = '';
  }
  pushedHistory = false;
  ytState.query = '';
  ytState.fetchSeq++;
  ytState.loading = false;
  ytState.playingId = null;
  ytState.activeChannelId = null;
  ytState.activeChannelTitle = '';
  ytState.activePlaylistId = null;
  ytState.activePlaylistTitle = '';
  clearSearch();
  ytState.continuation = null;
  ytState.statusMessage = '';
  if (typeof document !== 'undefined') document.body.classList.remove('yt-feed-active');
}

let playlistParent = { query: '', continuation: null as string | null };

function closePlaylist(): void {
  ytState.fetchSeq++;
  ytState.loading = false;
  ytState.error = '';
  ytState.activePlaylistId = null;
  ytState.activePlaylistTitle = '';
  ytState.playlistVideos = [];
  ytState.query = playlistParent.query;
  ytState.continuation = playlistParent.continuation;
  render();
  if (ytState.query.trim() && !ytState.searchResults) void runChannelSearch(render);
}

function stepBackYoutube(): boolean {
  if (ytState.playingId) {
    ytState.playingId = null;
    render();
    return true;
  }
  if (ytState.activePlaylistId) {
    closePlaylist();
    return true;
  }
  if (ytState.activeChannelId) {
    ytState.fetchSeq++;
    ytState.loading = false;
    ytState.activeChannelId = null;
    ytState.activeChannelTitle = '';
    ytState.query = '';
    clearSearch();
    ytState.continuation = null;
    render();
    return true;
  }
  if (ytState.query.trim()) {
    ytState.query = '';
    clearSearch();
    render();
    return true;
  }
  closeYoutubeFeed();
  return false;
}

function bindYoutubeLifecycle(): void {
  onStateChange('welcome:home', closeYoutubeFeed);
  onStateChange('study:changed', closeYoutubeFeed);
  onStateChange('booklet:refresh', closeYoutubeFeed);
  if (typeof document !== 'undefined') {
    document.addEventListener('screen:transition', closeYoutubeFeed);
    document.addEventListener('profile-screen:opening', closeYoutubeFeed);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => {
      if (!document.body.classList.contains('yt-feed-active')) return;
      const stayed = stepBackYoutube();
      if (stayed) {
        window.history?.pushState?.({ ytFeed: true }, '');
        pushedHistory = true;
      }
    });
  }
}

function registerYoutubeActions(): void {
  registerActions({
    'open-youtube-feed': () => openYoutubeFeed(),
    'close-youtube-feed': () => closeYoutubeFeed(),
    'yt-clear-query': () => { ytState.query = ''; clearSearch(); render(); },
    'yt-open-channel': (el) => {
      ytState.activeChannelId = el.dataset.channelId || null;
      ytState.activeChannelTitle = el.dataset.channelTitle || 'Kanal';
      ytState.activePlaylistId = null;
      ytState.activePlaylistTitle = '';
      ytState.activeTab = 'videos';
      ytState.query = '';
      clearSearch();
      ytState.channelVideos = [];
      ytState.channelPlaylists = [];
      getOverlay()?.scrollTo({ top: 0, behavior: 'auto' });
      void loadActiveChannel(render);
    },
    'yt-close-channel': () => {
      ytState.fetchSeq++;
      ytState.loading = false;
      ytState.activeChannelId = null;
      ytState.activeChannelTitle = '';
      ytState.activePlaylistId = null;
      ytState.activePlaylistTitle = '';
      ytState.query = '';
      clearSearch();
      ytState.continuation = null;
      render();
    },
    'yt-switch-tab': (el) => {
      const next = el.dataset.tab === 'playlists' ? 'playlists' : 'videos';
      if (next === ytState.activeTab) return;
      ytState.activeTab = next;
      void loadActiveChannel(render);
    },
    'yt-open-playlist': (el) => {
      playlistParent = { query: ytState.query, continuation: ytState.continuation };
      if (ytState.searching) clearSearch();
      ytState.activePlaylistId = el.dataset.playlistId || null;
      ytState.activePlaylistTitle = el.dataset.playlistTitle || 'Oynatma Listesi';
      ytState.playlistVideos = [];
      ytState.query = '';
      getOverlay()?.scrollTo({ top: 0, behavior: 'auto' });
      void loadActivePlaylist(render);
    },
    'yt-close-playlist': closePlaylist,
    'yt-load-more': () => { void handleLoadMore(render); },
    'yt-toggle-add': () => {
      if (!canManageChannels()) return;
      ytState.addOpen = !ytState.addOpen;
      ytState.statusMessage = '';
      render();
    },
    'yt-add-channel': () => { void handleAddChannel(render); },
    'yt-remove-channel': (el) => { void handleRemoveChannel(el.dataset.channel || '', render); },
    'yt-play-video': (el) => {
      const id = el.dataset.videoId || '';
      if (!id) return;
      ytState.playingId = id;
      ytState.watchedIds.add(id);
      render();
      getOverlay()?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    'yt-copy-link': (el) => {
      const url = el.dataset.url || '';
      if (url && typeof navigator !== 'undefined' && navigator.clipboard) {
        void navigator.clipboard.writeText(url).catch(() => {});
        const prev = el.innerHTML;
        el.innerHTML = CHECK_SVG;
        setTimeout(() => { el.innerHTML = prev; }, 1500);
      }
    },
    'yt-toggle-save': (el) => {
      const id = el.dataset.videoId || '';
      if (id) handleToggleSaveVideo(id, render);
    },
    'yt-float-player': (el) => {
      const id = el.dataset.videoId || '';
      const all = [...getSavedYoutubeVideos(), ...ytState.feedVideos, ...ytState.channelVideos, ...ytState.playlistVideos, ...(ytState.searchResults ?? [])];
      const video = all.find((v) => v.videoId === id);
      if (!video) return;
      ytState.playingId = null;
      render();
      openFloatingYoutubePlayer(video);
    },
    'yt-close-player': () => { ytState.playingId = null; render(); },
  });
}

export function initYoutubeFeed(): void {
  if (initialized) return;
  initialized = true;
  bindYoutubeLifecycle();
  registerYoutubeActions();
}
