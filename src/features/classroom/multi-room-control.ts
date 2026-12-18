import { getMonitor, saveMonitor } from './room-monitor.ts';
import { Send } from 'lucide';
import { icon as lucideIcon } from '../../shared/icon.ts';
import { readJson, writeJson } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';
import { onStateChange, state as appState } from '../../app/state.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { sendRoomPushBroadcast } from './push-notifications.ts';
import {
  fetchOrgRoomsOverview,
  renderBatchFeedHtml,
  renderBatchMembersHtml,
  type BatchOverviewData,
  type RoomControlSettings,
} from './multi-room-overview.ts';
export type { RoomControlSettings } from './multi-room-overview.ts';
import { ensureFreshSession } from '../../app/auth-bridge.ts';
import { classroomRpc, type OpenRoom } from '../../data/classroom.ts';

const ROOM_SETTINGS_KEY = StorageKeys.CLASSROOM_ROOM_SETTINGS;

type SettingsMap = Record<string, RoomControlSettings>;
type BatchTab = 'feed' | 'members' | 'manage';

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
  return getMonitor(roomId)?.settings ?? loadAllSettings()[roomId] ?? {};
}

export function applyBatchRoomSettings(
  roomIds: readonly string[],
  patch: RoomControlSettings,
): SettingsMap {
  const map = loadAllSettings();
  for (const id of roomIds) {
    if (!id) continue;
    saveMonitor(id, patch);
    map[id] = { ...(map[id] ?? {}), ...patch };
  }
  saveAllSettings(map);
  return map;
}

export function renderBatchControlBarHtml(
  rooms: readonly OpenRoom[],
  selectedIds: ReadonlySet<string>,
  activeTab: BatchTab = 'manage',
  overview: BatchOverviewData = { members: [], events: [] },
  loading = false,
): string {
  if (rooms.length === 0) return '';
  const allSelected = rooms.length > 0 && rooms.every(r => selectedIds.has(r.roomId));
  const dis = selectedIds.size === 0 ? 'disabled' : '';
  const bodyHtml = activeTab === 'feed'
    ? (loading ? '<div class="exit-log-empty">Yükleniyor…</div>' : renderBatchFeedHtml(overview.events))
    : activeTab === 'members'
      ? (loading ? '<div class="exit-log-empty">Yükleniyor…</div>' : renderBatchMembersHtml(overview.members, overview.events, getRoomControlSettings))
      : `
        <div class="batch-ctrl-actions">
          <button type="button" class="room-ctrl-pill" data-batch-action="reset-timer" ${dis}>Süreyi Sıfırla</button>
          <button type="button" class="room-ctrl-pill" data-batch-action="start-break-10" ${dis}>10 dk Teneffüs</button>
          <button type="button" class="room-ctrl-pill" data-batch-action="end-break" ${dis}>Dersi Başlat</button>
          <button type="button" class="room-ctrl-pill" data-batch-action="allowance-5" ${dis}>Hak: 5 dk</button>
          <button type="button" class="room-ctrl-pill" data-batch-action="allowance-15" ${dis}>Hak: 15 dk</button>
        </div>
        <div class="room-announcement-box">
          <input type="text" id="batchAnnouncementInput" class="room-form-input" maxlength="280" placeholder="Seçili sınıflara toplu duyuru…" aria-label="Toplu duyuru" autocomplete="off">
          <button type="button" class="btn-send-announcement" data-batch-action="send-announcement" aria-label="Toplu duyuru gönder" title="Gönder" ${dis}>${lucideIcon(Send, 18)}</button>
        </div>
      `;

  return `
    <div class="batch-ctrl-card" id="batchRoomControlCard">
      <div class="batch-ctrl-head">
        <span class="batch-ctrl-title">Toplu Yönetim (${selectedIds.size}/${rooms.length})</span>
        <button type="button" class="room-ctrl-pill" data-batch-action="toggle-all">${allSelected ? 'Temizle' : 'Tümü'}</button>
      </div>
      <div class="batch-ctrl-rooms">
        ${rooms.map(r => {
          const checked = selectedIds.has(r.roomId);
          return `<button type="button" class="batch-room-chip ${checked ? 'is-active' : ''}" data-batch-room="${escapeHtml(r.roomId)}" aria-pressed="${checked}">${escapeHtml(r.roomName)} · ${r.participantCount}</button>`;
        }).join('')}
      </div>
      <div class="room-seg-tabs" role="tablist" aria-label="Toplu görünüm">
        <button type="button" class="room-seg-tab ${activeTab === 'feed' ? 'active' : ''}" data-batch-tab="feed" role="tab" aria-selected="${activeTab === 'feed'}">Akış</button>
        <button type="button" class="room-seg-tab ${activeTab === 'members' ? 'active' : ''}" data-batch-tab="members" role="tab" aria-selected="${activeTab === 'members'}">Katılımcılar (${overview.members.length})</button>
        <button type="button" class="room-seg-tab ${activeTab === 'manage' ? 'active' : ''}" data-batch-tab="manage" role="tab" aria-selected="${activeTab === 'manage'}">Yönetim</button>
      </div>
      <div class="batch-ctrl-body">${bodyHtml}</div>
      <p class="batch-ctrl-status" id="batchCtrlStatus" role="status" aria-live="polite"></p>
    </div>
  `;
}

const batchSelectedRoomIds = new Set<string>();
let batchBound = false;
let batchTab: BatchTab = 'feed';
let batchOverview: BatchOverviewData = { members: [], events: [] };
let batchLoading = false;
let autoSelectedOnce = false;

async function handleBatchAction(
  action: string | undefined,
  btn: HTMLButtonElement,
  lastRooms: OpenRoom[],
  onRefreshActive: () => void,
  paint: () => void,
  refreshOverview: () => Promise<void>,
  setStatus: (msg: string) => void,
): Promise<void> {
  if (action === 'toggle-all') {
    const allSel = lastRooms.every(r => batchSelectedRoomIds.has(r.roomId));
    batchSelectedRoomIds.clear();
    if (!allSel) lastRooms.forEach(r => batchSelectedRoomIds.add(r.roomId));
    paint();
    void refreshOverview();
    return;
  }
  const ids = Array.from(batchSelectedRoomIds);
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
  } else if (action === 'allowance-5' || action === 'allowance-15') {
    const min = action === 'allowance-5' ? 5 : 15;
    applyBatchRoomSettings(ids, { allowanceMin: min });
    onRefreshActive();
    setStatus(`${ids.length} sınıfın çıkma hakkı ${min} dk yapıldı ✓`);
  } else if (action === 'send-announcement') {
    const input = document.getElementById('batchAnnouncementInput') as HTMLInputElement | null;
    const text = input?.value.trim() || '';
    if (!text) return;
    btn.disabled = true;
    const results = await Promise.allSettled(ids.map(async id => {
      const auth = await ensureFreshSession();
      if (!auth) throw new Error('Oturum gerekli.');
      await classroomRpc(auth, 'publish_room_announcement', { p_room_id: id, p_connection_id: null, p_text: text });
      void sendRoomPushBroadcast(id, 'Kurum Duyurusu', text);
      return true;
    }));
    const sent = results.filter(r => r.status === 'fulfilled' && r.value).length;
    if (input && sent === ids.length) input.value = '';
    btn.disabled = false;
    setStatus(`${sent}/${ids.length} sınıfa duyuru gönderildi.`);
  }
}

function bindBatchSlotListeners(
  slot: HTMLElement,
  lastRooms: OpenRoom[],
  onRefreshActive: () => void,
  paint: () => void,
  refreshOverview: () => Promise<void>,
): void {
  const setStatus = (msg: string) => {
    const status = slot.querySelector('#batchCtrlStatus');
    if (status) status.textContent = msg;
  };

  slot.querySelectorAll<HTMLButtonElement>('[data-batch-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.batchTab as BatchTab | undefined;
      if (!t) return;
      batchTab = t;
      paint();
      if (t !== 'manage') void refreshOverview();
    });
  });

  slot.querySelectorAll<HTMLButtonElement>('[data-batch-room]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.batchRoom;
      if (!id) return;
      if (batchSelectedRoomIds.has(id)) batchSelectedRoomIds.delete(id);
      else batchSelectedRoomIds.add(id);
      paint();
      void refreshOverview();
    });
  });

  slot.querySelectorAll<HTMLButtonElement>('[data-batch-kick-user]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const roomId = btn.dataset.batchKickRoom;
      const userId = btn.dataset.batchKickUser;
      if (!roomId || !userId) return;
      btn.disabled = true;
      try {
        const auth = await ensureFreshSession();
        if (!auth) throw new Error('Oturum sona erdi');
        const result = await classroomRpc(auth, 'kick_room_member', { p_room_id: roomId, p_target_user_id: userId });
        if (result !== true) throw new Error('İşlem doğrulanamadı');
      } catch {
        btn.disabled = false;
        setStatus('Katılımcı çıkarılamadı. Yetkinizi ve bağlantınızı kontrol edin.');
        return;
      }
      batchOverview = { ...batchOverview, members: batchOverview.members.filter(m => !(m.roomId === roomId && m.userId === userId)) };
      paint();
      onRefreshActive();
      setStatus('Katılımcı sınıftan çıkarıldı ✓');
    });
  });

  slot.querySelectorAll<HTMLButtonElement>('[data-batch-action]').forEach(btn => {
    btn.addEventListener('click', () => void handleBatchAction(btn.dataset.batchAction, btn, lastRooms, onRefreshActive, paint, refreshOverview, setStatus));
  });
}

export function initBatchRoomControls(onRefreshActive: () => void): void {
  if (batchBound || typeof document === 'undefined') return;
  batchBound = true;
  let lastRooms: OpenRoom[] = [];

  let revision = 0;
  const refreshOverview = async () => {
    const current = ++revision;
    const ids = Array.from(batchSelectedRoomIds);
    if (ids.length === 0) { batchOverview = { members: [], events: [] }; paint(); return; }
    batchLoading = true;
    paint();
    const overview = await fetchOrgRoomsOverview(ids).catch(() => null);
    if (current !== revision) return;
    if (!overview) {
      batchLoading = false;
      batchOverview = { members: [], events: [] };
      paint();
      const status = document.getElementById('batchCtrlStatus');
      if (status) status.textContent = 'Sınıf bilgileri alınamadı. Listeyi yenileyin.';
      return;
    }
    batchOverview = overview;
    batchLoading = false;
    paint();
  };

  const paint = () => {
    const slot = document.getElementById('onlineBatchControlSlot');
    if (!slot) return;
    if (!isInstitutionalStaff(appState.organization) || lastRooms.length < 2) {
      slot.hidden = true;
      slot.innerHTML = '';
      return;
    }
    slot.hidden = false;
    slot.innerHTML = renderBatchControlBarHtml(lastRooms, batchSelectedRoomIds, batchTab, batchOverview, batchLoading);
    bindBatchSlotListeners(slot, lastRooms, onRefreshActive, paint, refreshOverview);
  };

  onStateChange('auth:signout', () => {
    revision++;
    autoSelectedOnce = false;
    batchSelectedRoomIds.clear();
    batchOverview = { members: [], events: [] };
    lastRooms = [];
    paint();
  });

  document.addEventListener('online-room:rooms-updated', (ev) => {
    const detail = (ev as CustomEvent<OpenRoom[]>).detail;
    lastRooms = Array.isArray(detail) ? detail : [];
    revision++;
    batchLoading = false;
    for (const id of batchSelectedRoomIds) {
      if (!lastRooms.some(room => room.roomId === id)) batchSelectedRoomIds.delete(id);
    }
    if (!autoSelectedOnce && lastRooms.length >= 2) {
      autoSelectedOnce = true;
      lastRooms.forEach(r => batchSelectedRoomIds.add(r.roomId));
    }
    paint();
    if (isInstitutionalStaff(appState.organization) && lastRooms.length >= 2) {
      void refreshOverview();
    }
  });
}
