import { notifyStateChange } from './state.ts';

declare const __APP_RELEASE__: string | undefined;
const release = typeof __APP_RELEASE__ === 'string' ? __APP_RELEASE__ : '';
const interval = 60 * 1000;

interface RoomStatus {
  getState(): { roomId: string | null; connection: string };
  subscribe(listener: () => void): () => void;
}

let initialized = false;

export function initAppUpdate(room: RoomStatus): void {
  if (initialized || !release) return;
  initialized = true;
  let available = '';
  let checking = false;
  let notice: HTMLElement | null = null;

  function cleanUpdateQueryParams(): void {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('_app_release') && !url.searchParams.has('_app_reload')) return;
    url.searchParams.delete('_app_release');
    url.searchParams.delete('_app_reload');
    window.history?.replaceState?.(null, '', `${url.pathname}${url.search}${url.hash}` || '/');
  }

  function busy(): boolean {
    const state = room.getState();
    return Boolean(state.roomId) || state.connection === 'connecting';
  }

  async function reload(): Promise<void> {
    if (!available || busy()) return;
    notifyStateChange('progress:changed', { delayMs: 0 });
    await new Promise(resolve => setTimeout(resolve, 350));
    try {
      if ('caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map(k => window.caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.update().catch(() => {})));
      }
    } catch {
      // Cache temizleme başarısız olsa da zorla yenile.
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_app_release', available);
    url.searchParams.set('_app_reload', String(Date.now()));
    window.location.replace(url.href);
  }

  function render(): void {
    if (!available) return;
    const isBusy = busy();
    if (!notice) {
      notice = document.createElement('aside');
      notice.className = 'app-update';
      notice.setAttribute('role', 'dialog');
      notice.setAttribute('aria-modal', 'true');
      const card = document.createElement('div');
      card.className = 'app-update__card';
      const message = document.createElement('span');
      message.className = 'app-update__message';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Güncelle';
      button.addEventListener('click', () => { void reload(); });
      card.append(message, button);
      notice.append(card);
      document.body.append(notice);
    }
    notice.classList.toggle('is-blocking', !isBusy);
    const message = notice.querySelector<HTMLElement>('.app-update__message');
    const button = notice.querySelector<HTMLButtonElement>('button');
    if (message) message.textContent = isBusy
      ? 'Yeni sürüm hazır. Sınıf bittikten sonra güncelleyebilirsin.'
      : 'Yeni sürüm hazır. Devam etmek için güncelle.';
    if (button) button.disabled = isBusy;
  }

  async function check(): Promise<void> {
    if (checking || document.hidden) return;
    checking = true;
    try {
      const url = new URL('./version.json', document.baseURI);
      url.searchParams.set('_', String(Date.now()));
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) return;
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object' || !('release' in data) || typeof data.release !== 'string'
        || !/^[0-9a-f-]{36}$/i.test(data.release)) return;
      available = data.release === release ? '' : data.release;
      if (!available) { notice?.remove(); notice = null; cleanUpdateQueryParams(); return; }
      cleanUpdateQueryParams();
      render();
    } catch {
      // Offline and temporary deployment errors are retried on the next check.
    } finally { checking = false; }
  }

  room.subscribe(() => {
    if (available) render();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); });
  window.addEventListener('pageshow', () => { void check(); });
  window.addEventListener('focus', () => { void check(); });
  window.addEventListener('online', () => { void check(); });
  window.setInterval(() => { void check(); }, interval);
  void check();
}
