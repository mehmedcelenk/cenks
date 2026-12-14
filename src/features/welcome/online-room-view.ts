import type { OpenRoom } from '../../data/classroom.ts';
import { escapeHtml } from '../../shared/escape.ts';

export interface OnlineRoomRenderState {
  readonly loading: boolean;
  readonly listError: string;
  readonly actionError: string;
  readonly rooms: readonly OpenRoom[];
  readonly activeRoomId?: string | null;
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
      <section id="onlineActiveRoomSlot" class="active-room-card" hidden aria-label="Aktif sınıf">
        <div class="active-room-head">
          <div class="active-room-ident">
            <span class="active-room-dot" aria-hidden="true"></span>
            <strong id="activeRoomName" class="active-room-name">Sınıf</strong>
            <span id="activeRoomMeta" class="active-room-meta" data-role="room-connection">Bağlanılıyor…</span>
          </div>
          <div class="active-room-actions">
            <button type="button" class="online-room-icon-btn is-sm" data-action="open-room-qr" aria-label="Sınıf QR" title="Sınıf QR"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1"/></svg></button>
            <button type="button" class="online-room-icon-btn is-sm is-danger" data-action="leave-current-room" aria-label="Sınıftan ayrıl" title="Sınıftan ayrıl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></button>
            <button type="button" class="online-room-icon-btn is-sm is-danger" id="btnActiveCloseRoom" data-action="close-room-globally" aria-label="Sınıfı bitir" title="Sınıfı bitir" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
          </div>
        </div>
        <p class="room-error" data-role="room-error" role="alert"></p>
        <div id="onlineStudentPanel" class="active-room-body" hidden>
          <p class="room-announcement" data-role="room-announcement">Henüz duyuru yok.</p>
          <div class="room-stats-list" id="studentLeaderboardList"></div>
        </div>
        <div id="onlineTeacherPanel" class="active-room-body" hidden>
          <div class="room-seg-tabs" role="tablist" aria-label="Sınıf yönetimi">
            <button type="button" class="room-seg-tab active" data-action="switch-room-tab" data-tab="feed" role="tab" aria-selected="true">Akış</button>
            <button type="button" class="room-seg-tab" data-action="switch-room-tab" data-tab="stats" role="tab" aria-selected="false">Katılımcılar</button>
            <button type="button" class="room-seg-tab" data-action="switch-room-tab" data-tab="settings" role="tab" aria-selected="false">Yönetim</button>
          </div>
          <div class="room-tab-content" id="roomTabContentFeed">
            <div class="exit-log-list" id="teacherExitLogsList"></div>
          </div>
          <div class="room-tab-content" id="roomTabContentStats" style="display:none;">
            <div class="room-stats-list" id="teacherStatsList"></div>
          </div>
          <div class="room-tab-content" id="roomTabContentSettings" style="display:none;">
            <div class="room-ctrl-card">
              <div class="room-ctrl-row">
                <span class="room-ctrl-label">Hak</span>
                <div class="room-wheel" id="roomAllowanceWheel" data-wheel="allowance" data-val="15" tabindex="0" role="spinbutton" aria-label="Çıkma hakkı (dakika)" aria-valuenow="15" aria-valuemin="0" aria-valuemax="120">
                  <span class="rw-side" data-rw-prev>14</span>
                  <strong class="rw-main" data-rw-cur>15 dk</strong>
                  <span class="rw-side" data-rw-next>16</span>
                </div>
                <button type="button" class="room-ctrl-pill" id="btnResetReportWindow" title="Rapor ve çıkış sürelerini şu andan başlat">Süreyi Sıfırla</button>
              </div>
              <div class="room-ctrl-row">
                <span class="room-ctrl-label">Teneffüs</span>
                <div class="room-wheel" id="roomBreakWheel" data-wheel="break" data-val="10" tabindex="0" role="spinbutton" aria-label="Teneffüs süresi (dakika)" aria-valuenow="10" aria-valuemin="0" aria-valuemax="120">
                  <span class="rw-side" data-rw-prev>9</span>
                  <strong class="rw-main" data-rw-cur>10 dk</strong>
                  <span class="rw-side" data-rw-next>11</span>
                </div>
                <button type="button" class="room-ctrl-pill" id="btnWheelBreakToggle" data-break-action="wheel">Başlat</button>
                <span class="room-ctrl-status" id="roomBreakStatus">Ders devam ediyor</span>
              </div>
              <div class="room-ctrl-row is-col">
                <div class="room-ctrl-head">
                  <span class="room-ctrl-label">Ders Saatleri</span>
                  <span class="room-ctrl-hint">dışı otomatik teneffüs</span>
                </div>
                <div id="lessonSlotsList" class="room-slot-chips"></div>
                <div class="room-ctrl-time-row">
                  <input type="time" id="lessonSlotFrom" value="08:30" aria-label="Ders başlangıç" class="room-ctrl-time">
                  <span class="room-ctrl-dash" aria-hidden="true">–</span>
                  <input type="time" id="lessonSlotTo" value="12:30" aria-label="Ders bitiş" class="room-ctrl-time">
                  <button type="button" class="room-ctrl-add" id="btnAddLessonSlot" aria-label="Ders saati ekle" title="Ekle"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg></button>
                </div>
              </div>
            </div>
            <div class="room-announcement-box">
              <input type="text" id="inputBroadcastMsg" class="room-form-input" maxlength="280" placeholder="Sınıfa duyuru gönder…" aria-label="Sınıf duyurusu" autocomplete="off">
              <button type="button" class="btn-send-announcement" data-action="send-broadcast-message" aria-label="Gönder" title="Gönder"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z"/><path d="M6 12h16"/></svg></button>
            </div>
          </div>
        </div>
      </section>
      <section class="online-room-list-section" aria-labelledby="onlineRoomsLabel">
        <h2 class="online-room-section-label" id="onlineRoomsLabel">CANLI SINIFLAR</h2>
        <div class="online-room-list" id="onlineOpenRoomsList" aria-live="polite"></div>
        <p class="online-room-error" id="onlineRoomError" role="alert" aria-live="polite"></p>
      </section>
      <div id="onlineBatchControlSlot" hidden></div>
      <div id="onlineOrgSection"></div>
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

  const listSection = listEl.closest?.<HTMLElement>('.online-room-list-section');
  const visibleRooms = state.activeRoomId
    ? state.rooms.filter(room => room.roomId !== state.activeRoomId)
    : state.rooms;
  if (listSection) {
    listSection.hidden = Boolean(state.activeRoomId) && !state.loading && !state.listError && visibleRooms.length === 0;
  }

  if (state.loading && visibleRooms.length === 0) {
    listEl.innerHTML = '<div class="online-room-state">Sınıflar yükleniyor…</div>';
    return;
  }
  if (state.listError) {
    listEl.innerHTML = `<div class="online-room-state is-error"><span>${escapeHtml(state.listError)}</span><button type="button" class="online-room-retry" data-action="online-refresh-rooms" aria-label="Tekrar dene" title="Tekrar dene"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg></button></div>`;
    return;
  }
  if (visibleRooms.length === 0) {
    listEl.innerHTML = '<div class="online-room-state">Şu anda açık sınıf yok.</div>';
    return;
  }
  listEl.innerHTML = visibleRooms.map(room => `
    <button type="button" class="online-room-row" data-action="online-join-listed-room" data-room-id="${escapeHtml(room.roomId)}"${state.pendingAction ? ' disabled' : ''}>
      <span class="online-room-row-name">${escapeHtml(room.roomName)}</span>
      <span class="online-room-row-meta">${room.participantCount} kişi</span>
      <span class="online-room-row-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></span>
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
