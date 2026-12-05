declare const __APP_RELEASE__: string | undefined;
const release = typeof __APP_RELEASE__ === 'string' ? __APP_RELEASE__ : '';
const interval = 5 * 60 * 1000;

interface RoomStatus {
  getState(): { roomId: string | null; connection: string };
  subscribe(listener: () => void): () => void;
}

let initialized = false;

export function initAppUpdate(room: RoomStatus): void {
  if (initialized || !release) return;
  initialized = true;
  const attemptedRelease = new URL(window.location.href).searchParams.get('_app_release');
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

  function reload(): void {
    if (!available || busy()) return;
    const url = new URL(window.location.href);
    url.searchParams.set('_app_release', available);
    url.searchParams.set('_app_reload', String(Date.now()));
    window.location.replace(url.href);
  }

  function render(): void {
    if (!available) return;
    if (!notice) {
      notice = document.createElement('aside');
      notice.className = 'app-update';
      notice.setAttribute('role', 'status');
      notice.setAttribute('aria-live', 'polite');
      const message = document.createElement('span');
      message.className = 'app-update__message';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Güncelle';
      button.addEventListener('click', reload);
      notice.append(message, button);
      document.body.append(notice);
    }
    const message = notice.querySelector<HTMLElement>('.app-update__message');
    const button = notice.querySelector<HTMLButtonElement>('button');
    if (message) message.textContent = busy()
      ? 'Yeni sürüm hazır. Sınıf oturumu bittikten sonra güncelleyebilirsiniz.'
      : 'Yeni sürüm hazır.';
    if (button) button.disabled = busy();
  }

  async function check(autoReload: boolean): Promise<void> {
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
      // A stale HTML response must never create an automatic reload loop.
      if (autoReload && !busy() && attemptedRelease !== available) reload();
      else { cleanUpdateQueryParams(); render(); }
    } catch {
      // Offline and temporary deployment errors are retried on the next check.
    } finally { checking = false; }
  }

  room.subscribe(() => {
    if (available && !busy() && attemptedRelease !== available) reload();
    else render();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(true); });
  window.addEventListener('online', () => { void check(true); });
  window.setInterval(() => { void check(true); }, interval);
  void check(true);
}
