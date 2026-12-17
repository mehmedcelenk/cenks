import { state } from '../../app/state.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import {
  addSavedYoutubeChannel,
  fetchChannelPlaylists,
  fetchChannelVideos,
  fetchPlaylistVideos,
  fetchYoutubeContinuation,
  fetchYoutubeFeed,
  filterYoutubeVideos,
  getSavedYoutubeChannels,
  getSavedYoutubeVideos,
  loadOrgYoutubeChannels,
  removeSavedYoutubeChannel,
  searchChannelVideos,
  type SearchCursor,
  toggleSavedYoutubeVideo,
  type YoutubeChannelMeta,
  type YoutubePlaylistItem,
  type YoutubeVideoItem,
} from './youtube-store.ts';
import type { YoutubeChannelTab, YoutubeViewState } from './youtube-view.ts';

export const ytState = {
  feedVideos: [] as YoutubeVideoItem[],
  channelsMeta: [] as YoutubeChannelMeta[],
  channelVideos: [] as YoutubeVideoItem[],
  channelPlaylists: [] as YoutubePlaylistItem[],
  playlistVideos: [] as YoutubeVideoItem[],
  searchLists: [] as YoutubePlaylistItem[],
  cursors: [] as SearchCursor[],
  searching: false,
  searchResults: null as YoutubeVideoItem[] | null,
  continuation: null as string | null,
  query: '',
  loading: false,
  loadingMore: false,
  error: '',
  statusMessage: '',
  playingId: null as string | null,
  watchedIds: new Set<string>(),
  addOpen: false,
  activeChannelId: null as string | null,
  activeChannelTitle: '',
  activeTab: 'videos' as YoutubeChannelTab,
  activePlaylistId: null as string | null,
  activePlaylistTitle: '',
  fetchSeq: 0,
};

export function canManageChannels(): boolean {
  return isInstitutionalStaff(state.organization);
}

export function getVisibleVideos(): YoutubeVideoItem[] {
  if (ytState.activePlaylistId) return filterYoutubeVideos(ytState.playlistVideos, ytState.query, null);
  if (ytState.query.trim() && ytState.searchResults !== null) return ytState.searchResults;
  if (ytState.activeChannelId) {
    return filterYoutubeVideos(ytState.channelVideos, ytState.query, null);
  }
  return filterYoutubeVideos(ytState.feedVideos, ytState.query, null);
}

export function buildYoutubeViewState(): YoutubeViewState {
  const search = Boolean(ytState.query.trim() && !ytState.activePlaylistId);
  return {
    isOwner: canManageChannels(),
    channels: getSavedYoutubeChannels(),
    savedVideos: getSavedYoutubeVideos(),
    channelsMeta: ytState.channelsMeta,
    videos: getVisibleVideos(),
    playlists: search ? ytState.searchLists : ytState.channelPlaylists,
    activeChannelId: ytState.activeChannelId,
    activeChannelTitle: ytState.activeChannelTitle,
    activeTab: ytState.activeTab,
    activePlaylistId: ytState.activePlaylistId,
    activePlaylistTitle: ytState.activePlaylistTitle,
    query: ytState.query,
    loading: ytState.loading || ytState.searching,
    loadingMore: ytState.loadingMore,
    hasMore: search ? ytState.cursors.length > 0 : Boolean(ytState.continuation),
    error: ytState.error,
    statusMessage: ytState.statusMessage,
    playingId: ytState.playingId,
    watchedIds: ytState.watchedIds,
    addOpen: ytState.addOpen,
  };
}

let searchVersion = 0;

export function clearSearch(): void {
  searchVersion++;
  ytState.searching = false;
  ytState.searchLists = [];
  ytState.searchResults = null;
  ytState.cursors = [];
  ytState.error = '';
}

export async function runChannelSearch(render: () => void, more = false): Promise<void> {
  const query = ytState.query.trim();
  if (!query || ytState.activePlaylistId || ytState.loading || ytState.searching) return;
  const version = ++searchVersion;
  const channels: SearchCursor[] = ytState.activeChannelId
    ? [{ channelId: ytState.activeChannelId, channelTitle: ytState.activeChannelTitle }]
    : ytState.channelsMeta.map(({ channelId, title }) => ({ channelId, channelTitle: title }));
  let cursors = more ? ytState.cursors : channels;
  if (!cursors.length) return;
  const videos = new Map((more ? ytState.searchResults ?? [] : getVisibleVideos()).map(v => [v.videoId, v]));
  const lists = new Map(ytState.searchLists.map(p => [p.playlistId, p]));
  ytState.searching = true;
  render();
  // İlk sonuçları hemen göster, sonraki sayfayı kullanıcı beklemeden getir.
  for (let page = 0; page < 2 && cursors.length; page++) {
    const results = await Promise.allSettled(cursors.map(c => searchChannelVideos(c, query)));
    if (version !== searchVersion) return;
    const next: SearchCursor[] = [];
    let failed = false;
    results.forEach((result, i) => {
      const cursor = cursors[i];
      if (result.status === 'rejected') {
        failed = true;
        next.push(cursor);
        return;
      }
      const { videos: items, playlists, continuation } = result.value;
      for (const v of items ?? []) videos.set(v.videoId, v);
      for (const p of playlists ?? []) lists.set(p.playlistId, p);
      if (continuation && continuation !== cursor.token) next.push({ ...cursor, token: continuation });
    });
    ytState.searchLists = [...lists.values()];
    ytState.searchResults = [...videos.values()];
    ytState.cursors = cursors = next;
    ytState.error = failed && !videos.size && !lists.size ? 'Arama tamamlanamadı. Tekrar deneyin.' : '';
    render();
    if (failed) break;
  }
  ytState.searching = false;
  render();
}

export async function reloadFeed(render: () => void, syncRemote = false): Promise<void> {
  const seq = ++ytState.fetchSeq;
  ytState.loading = true;
  ytState.error = '';
  render();
  const channels = syncRemote ? await loadOrgYoutubeChannels() : getSavedYoutubeChannels();
  if (seq !== ytState.fetchSeq) return;
  if (channels.length === 0) {
    ytState.feedVideos = [];
    ytState.channelsMeta = [];
    ytState.loading = false;
    render();
    return;
  }
  try {
    const res = await fetchYoutubeFeed(channels);
    if (seq !== ytState.fetchSeq) return;
    ytState.feedVideos = res.videos;
    ytState.channelsMeta = res.channelsMeta;
  } catch {
    if (seq !== ytState.fetchSeq) return;
    ytState.error = 'Videolar şu an alınamadı. Lütfen tekrar dene.';
  } finally {
    if (seq === ytState.fetchSeq) {
      ytState.loading = false;
      render();
      if (ytState.query.trim()) void runChannelSearch(render);
    }
  }
}

export async function loadActiveChannel(render: () => void): Promise<void> {
  if (!ytState.activeChannelId) return;
  const seq = ++ytState.fetchSeq;
  ytState.loading = true;
  ytState.error = '';
  ytState.continuation = null;
  render();
  try {
    if (ytState.activeTab === 'playlists') {
      const res = await fetchChannelPlaylists(ytState.activeChannelId, ytState.activeChannelTitle);
      if (seq !== ytState.fetchSeq) return;
      ytState.channelPlaylists = res.playlists;
      ytState.continuation = res.continuation;
    } else {
      const res = await fetchChannelVideos(ytState.activeChannelId, ytState.activeChannelTitle);
      if (seq !== ytState.fetchSeq) return;
      ytState.channelVideos = res.videos;
      ytState.continuation = res.continuation;
    }
  } catch {
    if (seq !== ytState.fetchSeq) return;
    ytState.error = 'Kanal içeriği yüklenemedi. Lütfen tekrar dene.';
  } finally {
    if (seq === ytState.fetchSeq) {
      ytState.loading = false;
      render();
      if (ytState.query.trim()) void runChannelSearch(render);
    }
  }
}

export async function loadActivePlaylist(render: () => void): Promise<void> {
  if (!ytState.activePlaylistId) return;
  const seq = ++ytState.fetchSeq;
  ytState.loading = true;
  ytState.error = '';
  ytState.continuation = null;
  render();
  try {
    const res = await fetchPlaylistVideos(ytState.activePlaylistId, ytState.activeChannelId || '', ytState.activeChannelTitle);
    if (seq !== ytState.fetchSeq) return;
    ytState.playlistVideos = res.videos;
    ytState.continuation = res.continuation;
  } catch {
    if (seq !== ytState.fetchSeq) return;
    ytState.error = 'Oynatma listesi yüklenemedi.';
  } finally {
    if (seq === ytState.fetchSeq) {
      ytState.loading = false;
      render();
      if (ytState.query.trim()) void runChannelSearch(render);
    }
  }
}

export async function handleLoadMore(render: () => void): Promise<void> {
  if (ytState.query.trim() && !ytState.activePlaylistId) return runChannelSearch(render, true);
  if (!ytState.continuation || ytState.loadingMore) return;
  const seq = ytState.fetchSeq;
  ytState.loadingMore = true;
  render();
  const kind = ytState.activeTab === 'playlists' && !ytState.activePlaylistId ? 'playlists' : 'videos';
  const res = await fetchYoutubeContinuation(ytState.continuation, kind, ytState.activeChannelId || '', ytState.activeChannelTitle);
  ytState.loadingMore = false;
  if (seq !== ytState.fetchSeq) return;
  ytState.continuation = res.continuation;
  if (kind === 'playlists') {
    const seen = new Set(ytState.channelPlaylists.map((p) => p.playlistId));
    ytState.channelPlaylists = [...ytState.channelPlaylists, ...res.playlists.filter((p) => !seen.has(p.playlistId))];
  } else if (ytState.activePlaylistId) {
    const seen = new Set(ytState.playlistVideos.map((v) => v.videoId));
    ytState.playlistVideos = [...ytState.playlistVideos, ...res.videos.filter((v) => !seen.has(v.videoId))];
  } else {
    const seen = new Set(ytState.channelVideos.map((v) => v.videoId));
    ytState.channelVideos = [...ytState.channelVideos, ...res.videos.filter((v) => !seen.has(v.videoId))];
  }
  render();
}

export async function handleAddChannel(render: () => void): Promise<void> {
  if (!canManageChannels()) return;
  const input = document.getElementById('ytChannelInput') as HTMLInputElement | null;
  const val = input?.value.trim() || '';
  if (!val) return;
  ytState.statusMessage = 'Kanal ekleniyor...';
  render();
  const res = await addSavedYoutubeChannel(val);
  if (input) input.value = '';
  ytState.statusMessage = res.synced ? 'Kanal eklendi ve tüm kurumla eşitlendi.' : 'Kanal eklendi (yerel).';
  void reloadFeed(render, false);
}

export function handleToggleSaveVideo(videoId: string, render: () => void): void {
  const all = [
    ...getSavedYoutubeVideos(),
    ...ytState.feedVideos,
    ...ytState.channelVideos,
    ...ytState.playlistVideos,
    ...(ytState.searchResults ?? []),
  ];
  const found = all.find((v) => v.videoId === videoId);
  if (!found) return;
  toggleSavedYoutubeVideo(found);
  render();
}

export async function handleRemoveChannel(ch: string, render: () => void): Promise<void> {
  if (!canManageChannels() || !ch) return;
  const r = await removeSavedYoutubeChannel(ch);
  ytState.statusMessage = r.synced ? 'Kanal kaldırıldı.' : 'Kanal yerel olarak kaldırıldı.';
  await reloadFeed(render, false);
}
