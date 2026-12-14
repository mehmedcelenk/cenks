import { registerActions } from '../../app/actions.ts';
import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { onStateChange } from '../../app/state.ts';
import {
  buildYoutubeViewState,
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
    if (ytState.activeChannelId && !ytState.activePlaylistId) {
      if (searchTimer) clearTimeout(searchTimer);
      if (!ytState.query.trim()) {
        ytState.searchResults = null;
        render();
        return;
      }
      searchTimer = setTimeout(() => { void runChannelSearch(render); }, 420);
    }
    render();
  });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && ytState.activeChannelId && !ytState.activePlaylistId && ytState.query.trim()) {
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
  ytState.playingId = null;
  ytState.activeChannelId = null;
  ytState.activeChannelTitle = '';
  ytState.activePlaylistId = null;
  ytState.activePlaylistTitle = '';
  ytState.searchResults = null;
  ytState.continuation = null;
  ytState.statusMessage = '';
  if (typeof document !== 'undefined') document.body.classList.remove('yt-feed-active');
}

function stepBackYoutube(): boolean {
  if (ytState.playingId) {
    ytState.playingId = null;
    render();
    return true;
  }
  if (ytState.activePlaylistId) {
    ytState.activePlaylistId = null;
    ytState.activePlaylistTitle = '';
    ytState.playlistVideos = [];
    ytState.query = '';
    ytState.continuation = null;
    render();
    return true;
  }
  if (ytState.activeChannelId) {
    ytState.activeChannelId = null;
    ytState.activeChannelTitle = '';
    ytState.query = '';
    ytState.searchResults = null;
    ytState.continuation = null;
    render();
    return true;
  }
  if (ytState.query.trim()) {
    ytState.query = '';
    ytState.searchResults = null;
    render();
    return true;
  }
  closeYoutubeFeed();
  return false;
}

export function initYoutubeFeed(): void {
  if (initialized) return;
  initialized = true;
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
  registerActions({
    'open-youtube-feed': () => openYoutubeFeed(),
    'close-youtube-feed': () => closeYoutubeFeed(),
    'yt-clear-query': () => { ytState.query = ''; ytState.searchResults = null; render(); },
    'yt-open-channel': (el) => {
      ytState.activeChannelId = el.dataset.channelId || null;
      ytState.activeChannelTitle = el.dataset.channelTitle || 'Kanal';
      ytState.activePlaylistId = null;
      ytState.activePlaylistTitle = '';
      ytState.activeTab = 'videos';
      ytState.query = '';
      ytState.searchResults = null;
      ytState.channelVideos = [];
      ytState.channelPlaylists = [];
      getOverlay()?.scrollTo({ top: 0, behavior: 'auto' });
      void loadActiveChannel(render);
    },
    'yt-close-channel': () => {
      ytState.activeChannelId = null;
      ytState.activeChannelTitle = '';
      ytState.activePlaylistId = null;
      ytState.activePlaylistTitle = '';
      ytState.query = '';
      ytState.searchResults = null;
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
      ytState.activePlaylistId = el.dataset.playlistId || null;
      ytState.activePlaylistTitle = el.dataset.playlistTitle || 'Oynatma Listesi';
      ytState.playlistVideos = [];
      ytState.query = '';
      getOverlay()?.scrollTo({ top: 0, behavior: 'auto' });
      void loadActivePlaylist(render);
    },
    'yt-close-playlist': () => {
      ytState.activePlaylistId = null;
      ytState.activePlaylistTitle = '';
      ytState.playlistVideos = [];
      ytState.query = '';
      ytState.continuation = null;
      render();
    },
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
        el.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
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
