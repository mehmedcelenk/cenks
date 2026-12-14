import type { OpenRoom } from '../../data/classroom.ts';
import { escapeHtml } from '../../shared/escape.ts';

export interface OnlineRoomRenderState {
  readonly loading: boolean;
  readonly listError: string;
  readonly actionError: string;
  readonly rooms: readonly OpenRoom[];
  readonly pendingAction: 'create' | 'join' | null;
}

export function ensureOnlineRoomModal(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let modal = document.getElementById('onlineRoomModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'onlineRoomModal';
  modal.className = 'online-screen';
  modal.setAttribute('aria-labelledby', 'onlineRoomTitle');
  modal.hidden = true;
  modal.innerHTML = `
    <div class="online-room-dialog">
      <header class="online-room-header">
        <button type="button" class="online-room-close-btn" id="btnOnlineClose" data-action="online-close-modal" aria-label="Geri" title="Geri"><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg></button>
        <h1 id="onlineRoomTitle">Sınıf</h1>
        <button type="button" class="online-room-icon-btn" id="btnOnlineRefresh" data-action="online-refresh-rooms" aria-label="Yenile" title="Yenile"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></button>
      </header>
      <section class="online-room-list-section" aria-labelledby="onlineRoomsLabel">
        <h2 class="online-room-section-label" id="onlineRoomsLabel">CANLI SINIFLAR</h2>
        <div class="online-room-list" id="onlineOpenRoomsList" aria-live="polite"></div>
        <p class="online-room-error" id="onlineRoomError" role="alert" aria-live="polite"></p>
      </section>
      <div id="onlineOrgSection"></div>
      <div id="onlineTeacherControlsSlot" style="margin-top:12px;"></div>
    </div>
  `;
  document.body?.appendChild?.(modal);
  return modal;
}

export function renderOnlineRoomModal(state: OnlineRoomRenderState): void {
  ensureOnlineRoomModal();
  const listEl = document.getElementById('onlineOpenRoomsList');
  const errorEl = document.getElementById('onlineRoomError');
  const refreshBtn = document.getElementById('btnOnlineRefresh') as HTMLButtonElement | null;
  const createBtn = document.getElementById('btnOnlineCreateRoom') as HTMLButtonElement | null;
  const joinBtn = document.getElementById('btnOnlineJoinRoom') as HTMLButtonElement | null;

  if (errorEl) errorEl.textContent = state.actionError;
  if (refreshBtn) refreshBtn.disabled = state.loading || Boolean(state.pendingAction);
  if (createBtn) {
    createBtn.disabled = Boolean(state.pendingAction);
    createBtn.textContent = state.pendingAction === 'create' ? 'Kuruluyor…' : 'Kur';
  }
  if (joinBtn) {
    joinBtn.disabled = Boolean(state.pendingAction);
    joinBtn.textContent = state.pendingAction === 'join' ? 'Katılınıyor…' : 'Katıl';
  }
  if (!listEl) return;

  if (state.loading && state.rooms.length === 0) {
    listEl.innerHTML = '<div class="online-room-state">Sınıflar yükleniyor…</div>';
    return;
  }
  if (state.listError) {
    listEl.innerHTML = `<div class="online-room-state is-error"><span>${escapeHtml(state.listError)}</span><button type="button" class="online-room-retry" data-action="online-refresh-rooms" aria-label="Tekrar dene" title="Tekrar dene"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></button></div>`;
    return;
  }
  if (state.rooms.length === 0) {
    listEl.innerHTML = '<div class="online-room-state">Şu anda açık sınıf yok.</div>';
    return;
  }
  listEl.innerHTML = state.rooms.map(room => `
    <button type="button" class="online-room-row" data-action="online-join-listed-room" data-room-id="${escapeHtml(room.roomId)}"${state.pendingAction ? ' disabled' : ''}>
      <span class="online-room-row-name">${escapeHtml(room.roomName)}</span>
      <span class="online-room-row-meta">${room.participantCount} kişi</span>
      <span class="online-room-row-arrow" aria-hidden="true">→</span>
    </button>
  `).join('');
}

export function getOnlineRoomInputValue(): string {
  const input = document.getElementById('onlineRoomNameInput') as HTMLInputElement | null;
  return input && typeof input.value === 'string' ? input.value.trim() : '';
}

export function setOnlineRoomModalOpen(open: boolean): void {
  const modal = ensureOnlineRoomModal();
  if (!modal) return;
  modal.hidden = !open;
  if (open) {
    const closeBtn = document.getElementById('btnOnlineClose');
    closeBtn?.focus?.();
  }
}
