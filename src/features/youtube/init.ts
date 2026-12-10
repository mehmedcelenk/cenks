import { registerActions } from '../../app/actions.ts';
import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { onStateChange, state } from '../../app/state.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import {
  addSavedYoutubeChannel,
  fetchYoutubeFeedVideos,
  filterYoutubeVideos,
  getSavedYoutubeChannels,
  loadOrgYoutubeChannels,
  removeSavedYoutubeChannel,
  type YoutubeVideoItem,
} from './youtube-store.ts';
import { renderYoutubeFeedHtml } from './youtube-view.ts';

let initialized = false;
let videos: YoutubeVideoItem[] = [];
let query = '';
let loading = false;
let error = '';
let playingId: string | null = null;
let addOpen = false;
let activeChannelId: string | null = null;
let activeChannelTitle = '';
let fetchSeq = 0;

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

function canManageChannels(): boolean {
  return isInstitutionalStaff(state.organization);
}

function render(): void {
  const el = getOverlay();
  if (!el) return;
  const activeElId = document.activeElement?.id || '';
  const channels = getSavedYoutubeChannels();
  el.innerHTML = renderYoutubeFeedHtml({
    isOwner: canManageChannels(),
    channels,
    videos: filterYoutubeVideos(videos, query, activeChannelId),
    activeChannelId,
    activeChannelTitle,
    query,
    loading,
    error,
    playingId,
    addOpen,
  });

  const searchInput = el.querySelector<HTMLInputElement>('#ytSearchInput');
  searchInput?.addEventListener('input', () => {
    query = searchInput.value;
    render();
  });
  if (activeElId === 'ytSearchInput' && searchInput) {
    searchInput.focus();
    searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
  }
  const chInput = el.querySelector<HTMLInputElement>('#ytChannelInput');
  chInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleAddChannel();
    }
  });
}

async function reloadVideos(syncRemote = false): Promise<void> {
  const seq = ++fetchSeq;
  loading = true;
  error = '';
  render();
  const channels = syncRemote ? await loadOrgYoutubeChannels() : getSavedYoutubeChannels();
  if (seq !== fetchSeq) return;
  if (channels.length === 0) {
    videos = [];
    loading = false;
    render();
    return;
  }
  try {
    const fetched = await fetchYoutubeFeedVideos(channels);
    if (seq !== fetchSeq) return;
    videos = fetched;
  } catch {
    if (seq !== fetchSeq) return;
    error = 'Videolar şu an alınamadı. Lütfen tekrar dene.';
  } finally {
    if (seq === fetchSeq) {
      loading = false;
      render();
    }
  }
}

async function handleAddChannel(): Promise<void> {
  if (!canManageChannels()) return;
  const input = document.getElementById('ytChannelInput') as HTMLInputElement | null;
  const val = input?.value.trim() || '';
  if (!val) return;
  await addSavedYoutubeChannel(val);
  if (input) input.value = '';
  void reloadVideos(false);
}

export function openYoutubeFeed(): void {
  const el = getOverlay();
  if (!el) return;
  dismissTransientOverlays();
  el.hidden = false;
  document.body.classList.add('yt-feed-active');
  render();
  void reloadVideos(true);
}

export function closeYoutubeFeed(): void {
  const el = document.getElementById('youtubeFeedScreen');
  if (el) el.hidden = true;
  playingId = null;
  activeChannelId = null;
  activeChannelTitle = '';
  if (typeof document !== 'undefined') document.body.classList.remove('yt-feed-active');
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
  registerActions({
    'open-youtube-feed': () => openYoutubeFeed(),
    'close-youtube-feed': () => closeYoutubeFeed(),
    'yt-open-channel': (el) => {
      activeChannelId = el.dataset.channelId || null;
      activeChannelTitle = el.dataset.channelTitle || 'Kanal';
      query = '';
      render();
      getOverlay()?.scrollTo({ top: 0, behavior: 'auto' });
    },
    'yt-close-channel': () => {
      activeChannelId = null;
      activeChannelTitle = '';
      query = '';
      render();
    },
    'yt-toggle-add': () => { if (!canManageChannels()) return; addOpen = !addOpen; render(); },
    'yt-add-channel': () => { void handleAddChannel(); },
    'yt-remove-channel': (el) => {
      if (!canManageChannels()) return;
      const ch = el.dataset.channel || '';
      if (!ch) return;
      void removeSavedYoutubeChannel(ch).then(() => reloadVideos(false));
    },
    'yt-play-video': (el) => {
      const id = el.dataset.videoId || '';
      if (!id) return;
      playingId = id;
      render();
      getOverlay()?.scrollTo({ top: 0, behavior: 'smooth' });
    },
    'yt-close-player': () => { playingId = null; render(); },
  });
}
