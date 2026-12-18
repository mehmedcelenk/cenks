const YOUTUBE_EMBED_ORIGIN = 'https://www.youtube-nocookie.com';
const PLAYER_SELECTOR = 'iframe[data-youtube-player]';
const PLAYING = 1;
const playerStates = new WeakMap<HTMLIFrameElement, number>();
let initialized = false;

export function buildYoutubeEmbedUrl(videoId: string): string {
  const url = new URL('/embed/' + encodeURIComponent(videoId), YOUTUBE_EMBED_ORIGIN);
  url.search = new URLSearchParams({
    autoplay: '1',
    rel: '0',
    playsinline: '1',
    modestbranding: '1',
    iv_load_policy: '3',
    enablejsapi: '1',
  }).toString();
  if (typeof window !== 'undefined') url.searchParams.set('origin', window.location.origin);
  return url.href;
}

export function isYoutubePlaying(): boolean {
  if (typeof document === 'undefined') return false;
  return getPlayers().some(player => playerStates.get(player) === PLAYING);
}

function isYoutubeEmbed(player: HTMLIFrameElement): boolean {
  return player.src.startsWith(YOUTUBE_EMBED_ORIGIN + '/embed/');
}

function getPlayers(): HTMLIFrameElement[] {
  return Array.from(document.querySelectorAll<HTMLIFrameElement>(PLAYER_SELECTOR)).filter(isYoutubeEmbed);
}

function subscribeToPlayer(player: HTMLIFrameElement): void {
  playerStates.delete(player);
  const source = player.contentWindow;
  // YouTube's embed handshake begins delivery of its initial and updated player info.
  source?.postMessage(JSON.stringify({ event: 'listening' }), YOUTUBE_EMBED_ORIGIN);
  source?.postMessage(JSON.stringify({
    event: 'command',
    func: 'addEventListener',
    args: ['onStateChange'],
  }), YOUTUBE_EMBED_ORIGIN);
}

function readPlayerState(data: unknown): number | undefined {
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return;
    }
  }
  if (!data || typeof data !== 'object' || !('event' in data)) return;
  if (data.event === 'onStateChange' && 'info' in data && typeof data.info === 'number') {
    return data.info;
  }
  if (data.event !== 'infoDelivery' && data.event !== 'initialDelivery') return;
  if (!('info' in data) || !data.info || typeof data.info !== 'object') return;
  if ('playerState' in data.info && typeof data.info.playerState === 'number') {
    return data.info.playerState;
  }
}

function handlePlayerMessage(event: MessageEvent<unknown>): void {
  if (event.origin !== YOUTUBE_EMBED_ORIGIN || !event.source) return;
  const player = getPlayers().find(frame => frame.contentWindow === event.source);
  if (!player) return;
  const state = readPlayerState(event.data);
  if (state !== undefined) playerStates.set(player, state);
}

export function initYoutubeTracking(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  window.addEventListener('message', handlePlayerMessage);
  document.addEventListener('load', event => {
    const player = event.target;
    if (player instanceof HTMLIFrameElement && player.matches(PLAYER_SELECTOR)
        && isYoutubeEmbed(player)) {
      subscribeToPlayer(player);
    }
  }, true);
  getPlayers().forEach(subscribeToPlayer);
}
