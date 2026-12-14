import { readJson, writeJson } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { state as appState } from '../../app/state.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { sendRoomPushBroadcast } from './push-notifications.ts';
import type { OpenRoom } from '../../data/classroom.ts';

const ROOM_SETTINGS_KEY = StorageKeys.CLASSROOM_ROOM_SETTINGS;

export interface RoomControlSettings {
  readonly allowanceMin?: number;
  readonly reportResetAt?: number;
  readonly breakUntil?: number | null;
}

type SettingsMap = Record<string, RoomControlSettings>;

const isSettingsMap = (v: unknown): v is SettingsMap =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function loadAllSettings(): SettingsMap {
  return { ...readJson(ROOM_SETTINGS_KEY, isSettingsMap, {}) };
}

function saveAllSettings(map: SettingsMap): void {
  writeJson(ROOM_SETTINGS_KEY, map);
}

export function getRoomControlSettings(roomId: string | null | undefined): RoomControlSettings {
  if (!roomId) return {};
  return loadAllSettings()[roomId] ?? {};
}

export function applyBatchRoomSettings(
  roomIds: readonly string[],
  patch: RoomControlSettings,
): SettingsMap {
  const map = loadAllSettings();
  for (const id of roomIds) {
    if (!id) continue;
    map[id] = { ...(map[id] ?? {}), ...patch };
  }
  saveAllSettings(map);
  return map;
}

export function renderBatchControlBarHtml(
  rooms: readonly OpenRoom[],
  selectedIds: ReadonlySet<string>,
): string {
  if (rooms.length === 0) return '';
  const allSelected = rooms.length > 0 && rooms.every(r => selectedIds.has(r.roomId));
  return `
    <div class="batch-ctrl-card" id="batchRoomControlCard">
      <div class="batch-ctrl-head">
        <span class="batch-ctrl-title">Toplu Sınıf Yönetimi</span>
        <button type="button" class="room-ctrl-pill" data-batch-action="toggle-all">${allSelected ? 'Seçimi Kaldır' : 'Tümünü Seç'}</button>
      </div>
      <div class="batch-ctrl-rooms">
        ${rooms.map(r => {
          const checked = selectedIds.has(r.roomId);
          return `<button type="button" class="batch-room-chip ${checked ? 'is-active' : ''}" data-batch-room="${escapeHtml(r.roomId)}" aria-pressed="${checked}">${escapeHtml(r.roomName)} · ${r.participantCount}</button>`;
        }).join('')}
      </div>
      <div class="batch-ctrl-actions">
        <button type="button" class="room-ctrl-pill" data-batch-action="reset-timer" ${selectedIds.size === 0 ? 'disabled' : ''}>Süreyi Sıfırla</button>
        <button type="button" class="room-ctrl-pill" data-batch-action="start-break-10" ${selectedIds.size === 0 ? 'disabled' : ''}>10 dk Teneffüs</button>
        <button type="button" class="room-ctrl-pill" data-batch-action="end-break" ${selectedIds.size === 0 ? 'disabled' : ''}>Dersi Başlat</button>
      </div>
      <div class="room-announcement-box">
        <input type="text" id="batchAnnouncementInput" class="room-form-input" maxlength="280" placeholder="Seçili sınıflara toplu duyuru…" aria-label="Toplu duyuru" autocomplete="off">
        <button type="button" class="btn-send-announcement" data-batch-action="send-announcement" aria-label="Toplu duyuru gönder" title="Gönder" ${selectedIds.size === 0 ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z"/><path d="M6 12h16"/></svg></button>
      </div>
      <p class="batch-ctrl-status" id="batchCtrlStatus" role="status" aria-live="polite"></p>
    </div>
  `;
}

const batchSelectedRoomIds = new Set<string>();
let batchBound = false;

export function initBatchRoomControls(onRefreshActive: () => void): void {
  if (batchBound || typeof document === 'undefined') return;
  batchBound = true;
  let lastRooms: OpenRoom[] = [];
  const paint = () => {
    const slot = document.getElementById('onlineBatchControlSlot');
    if (!slot) return;
    if (!isInstitutionalStaff(appState.organization) || lastRooms.length < 2) {
      slot.hidden = true;
      slot.innerHTML = '';
      return;
    }
    slot.hidden = false;
    slot.innerHTML = renderBatchControlBarHtml(lastRooms, batchSelectedRoomIds);
    const statusEl = document.getElementById('batchCtrlStatus');
    const setStatus = (msg: string) => { if (statusEl) statusEl.textContent = msg; };
    slot.querySelectorAll<HTMLButtonElement>('[data-batch-room]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.batchRoom;
        if (!id) return;
        if (batchSelectedRoomIds.has(id)) batchSelectedRoomIds.delete(id);
        else batchSelectedRoomIds.add(id);
        paint();
      });
    });
    slot.querySelectorAll<HTMLButtonElement>('[data-batch-action]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.batchAction;
        const ids = Array.from(batchSelectedRoomIds);
        if (action === 'toggle-all') {
          const allSel = lastRooms.every(r => batchSelectedRoomIds.has(r.roomId));
          batchSelectedRoomIds.clear();
          if (!allSel) lastRooms.forEach(r => batchSelectedRoomIds.add(r.roomId));
          paint();
          return;
        }
        if (ids.length === 0) return;
        if (action === 'reset-timer') {
          applyBatchRoomSettings(ids, { reportResetAt: Date.now(), breakUntil: null });
          onRefreshActive();
          setStatus(`${ids.length} sınıfın süresi sıfırlandı ✓`);
        } else if (action === 'start-break-10') {
          applyBatchRoomSettings(ids, { breakUntil: Date.now() + 10 * 60_000 });
          onRefreshActive();
          setStatus(`${ids.length} sınıfta 10 dk teneffüs başlatıldı ✓`);
        } else if (action === 'end-break') {
          applyBatchRoomSettings(ids, { breakUntil: null });
          onRefreshActive();
          setStatus(`${ids.length} sınıfta ders başlatıldı ✓`);
        } else if (action === 'send-announcement') {
          const input = document.getElementById('batchAnnouncementInput') as HTMLInputElement | null;
          const text = input?.value.trim() || '';
          if (!text) return;
          btn.disabled = true;
          await Promise.all(ids.map(id => sendRoomPushBroadcast(id, 'Kurum Duyurusu', text)));
          if (input) input.value = '';
          btn.disabled = false;
          setStatus(`${ids.length} sınıfa duyuru gönderildi ✓`);
        }
      });
    });
  };
  document.addEventListener('online-room:rooms-updated', (ev) => {
    const detail = (ev as CustomEvent<OpenRoom[]>).detail;
    lastRooms = Array.isArray(detail) ? detail : [];
    paint();
  });
}
