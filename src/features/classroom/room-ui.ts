import { updateTeacherFeed, updateTeacherStats } from './teacher-view.ts';
import { renderLeaderboardHtml } from './leaderboard-view.ts';
import { consumePendingRoomJoinFromUrl, peekPendingRoomJoin, takePendingRoomJoin } from './room-qr.ts';
import { isAuthenticated, showAuthModal } from '../../app/auth-bridge.ts';
import { isPushSubscribed, maybeShowPushOptInBar, sendRoomPushBroadcast } from './push-notifications.ts';
import { state as appState, store, notifyStateChange, onStateChange } from '../../app/state.ts';
import { canUseInstitutionalFeature, getOrganizationKey } from '../../shared/entitlements.ts';
import { showInstitutionalUpgradeNotice } from '../../app/institutional-notice.ts';
import { roomService, type RoomState } from './room-service.ts';
import { initFocusTracker } from './focus-tracker.ts';
import { initRoomAnswerEvents } from './room-answer-events.ts';
import { initClassroomCardHook } from './card-hook.ts';
import { initOrgAutoJoin } from './org-auto-join.ts';
import { initRoomPresenceRealtime } from './room-presence-realtime.ts';
import { initRoomPulse } from './room-pulse.ts';
import { closeRoomOverlays, setupRoomEvents } from './room-ui-actions.ts';

let initialized = false;
let lastMetrics = '';
let actionError = '';
let lastFocusedQuestionId: number | null = null;

function canManageRoom(room: RoomState): boolean {
  return room.isHost && canUseInstitutionalFeature(appState.organization, 'classroom_manage');
}

export function initRoomFeature(): void {
  initRoomAnswerEvents();
  initClassroomCardHook();
  initOrgAutoJoin();
  initRoomPresenceRealtime();
  initRoomPulse();
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  consumePendingRoomJoinFromUrl();
  initFocusTracker();
  initTeacherDrawerDrag();
  setupRoomEvents({
    toggleRoomDrawer,
    closeTeacherDrawer,
    closeStudentDrawer,
    switchTab,
    runRoomAction,
    sendAnnouncement,
    syncPushButtonState,
  });
  let lastOrgKey = getOrganizationKey(appState.organization);
  onStateChange('organization:changed', () => {
    const nextOrgKey = getOrganizationKey(appState.organization);
    if (nextOrgKey === lastOrgKey) return;
    lastOrgKey = nextOrgKey;
    renderRoom(roomService.getState());
  });
  onStateChange('study:changed', () => {
    void syncPushButtonState();
    void tryAutoJoinPendingRoom();
    if (isAuthenticated()) maybeShowPushOptInBar();
  });
  roomService.subscribe(renderRoom);
  void tryAutoJoinPendingRoom();
  void syncPushButtonState();
}

async function tryAutoJoinPendingRoom(): Promise<void> {
  if (roomService.getState().roomId) return;
  if (!peekPendingRoomJoin()) return;
  if (!isAuthenticated()) {
    showAuthModal('signin', 'Sınıfa katılmak için hesabınla giriş yap.');
    return;
  }
  const pendingRoomId = takePendingRoomJoin();
  if (!pendingRoomId) return;
  try {
    await roomService.joinRoom({ roomId: pendingRoomId, autoJoinOrg: true });
  } catch {
    // Oda kapalı veya bağlantı hatası varsa sessizce bırak.
  }
}

async function syncPushButtonState(): Promise<void> {
  const btn = document.getElementById('btnRoomPushToggle');
  if (!btn) return;
  const active = await isPushSubscribed();
  btn.classList.toggle('is-active', active);
  btn.setAttribute('aria-pressed', String(active));
}

function renderRoom(state: RoomState): void {
  document.body.classList.toggle('in-room', Boolean(state.roomId));
  const managed = canManageRoom(state);
  const roomStats: Record<number, { correct: number; wrong: number }> = {};
  if (state.roomId && managed) {
    for (const student of Object.values(state.studentStats)) {
      for (const [questionId, correct] of Object.entries(student.answers)) {
        const id = Number(questionId);
        const stat = roomStats[id] ?? { correct: 0, wrong: 0 };
        if (correct) stat.correct++;
        else stat.wrong++;
        roomStats[id] = stat;
      }
    }
  }
  const metrics = JSON.stringify([state.roomId, roomStats]);
  if (metrics !== lastMetrics) {
    lastMetrics = metrics;
    store.setIsRoomActive(Boolean(state.roomId));
    store.setRoomQuestionStats(roomStats);
    notifyStateChange('filter:updated');
  }
  if (!state.roomId || !managed) closeTeacherDrawer();
  if (!state.roomId || managed) closeStudentDrawer();
  if (!state.isHost && state.focusQuestionId && state.focusQuestionId !== lastFocusedQuestionId) {
    lastFocusedQuestionId = state.focusQuestionId;
    document.querySelector<HTMLElement>(`.booklet-question[data-qid="${state.focusQuestionId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  if (!state.roomId) {
    lastFocusedQuestionId = null;
    actionError = '';
    closeRoomOverlays();
  }
  updateTopRoomPill(state);
  renderStatus(state);
  updateStudentDrawer(state);
  updateTeacherFeed(state);
  updateTeacherStats(state, roomService.getPeerId(), managed);
}

function updateTopRoomPill(state: RoomState): void {
  const inRoom = Boolean(state.roomId);
  document.body?.classList?.toggle?.('in-room-session', inRoom);

  const profileBtn = document.getElementById('btnMasterConsole');
  if (profileBtn) {
    profileBtn.classList.toggle('is-in-room', inRoom);
    profileBtn.dataset.roomConnection = state.connection;
    profileBtn.title = inRoom ? `Seçenekler • Sınıf: ${state.roomName}` : 'Seçenekler';
    profileBtn.setAttribute('aria-label', inRoom ? `Seçenekler — Canlı Sınıf: ${state.roomName}` : 'Seçenekler');
  }

  const pill = document.getElementById('topRoomPill');
  if (!pill) return;
  pill.style.display = '';
  pill.hidden = false;
  pill.dataset.connection = state.connection;
  pill.dataset.role = state.isHost ? 'host' : 'participant';
  pill.dataset.action = inRoom ? 'toggle-teacher-drawer' : 'welcome-open-online';
  const text = pill.querySelector('.room-pill-text');
  if (text) {
    if (inRoom) {
      const role = state.isHost ? 'Hoca' : 'Katılımcı';
      const pending = state.connection === 'connected' ? '' : ' • Bağlantı bekleniyor';
      const fullDetail = `${state.roomName} • ${role} • ${state.participantCount} kişi${pending}`;
      text.textContent = `${state.roomName} • ${state.participantCount} kişi`;
      pill.title = state.error || fullDetail;
      pill.setAttribute('aria-label', `Sınıf: ${fullDetail}`);
    } else {
      text.textContent = 'Sınıf';
      pill.title = 'Sınıf';
      pill.setAttribute('aria-label', 'Sınıf');
    }
  }
}

function renderStatus(state: RoomState): void {
  const labels: Record<RoomState['connection'], string> = {
    idle: 'Sınıf bağlantısı kapalı',
    connecting: 'Sınıfa bağlanılıyor…',
    connected: 'Bağlı',
    reconnecting: 'Bağlantı bekleniyor; kayıtlar bu cihazda korunuyor.',
    error: 'Sınıf bağlantısı kurulamadı.',
  };
  document.querySelectorAll<HTMLElement>('[data-role="room-connection"]').forEach(el => {
    el.textContent = labels[state.connection];
  });
  document.querySelectorAll<HTMLElement>('[data-role="room-error"]').forEach(el => {
    el.textContent = actionError || state.error || '';
  });
  document.querySelectorAll<HTMLElement>('[data-role="room-announcement"]').forEach(el => {
    el.textContent = state.announcement?.text || 'Henüz duyuru yok.';
  });
}

function updateStudentDrawer(state: RoomState): void {
  const title = document.getElementById('studentDrawerTitle');
  if (title) title.textContent = state.roomName ? `${state.roomName} · ${state.participantCount}` : 'Sınıf';
  const summary = document.getElementById('studentRoomSummary');
  if (summary) { summary.textContent = ''; summary.hidden = true; }
  const selfId = roomService.getPeerId();
  const board = document.getElementById('studentLeaderboardList');
  if (board) board.innerHTML = canManageRoom(state) ? '' : renderLeaderboardHtml(Object.values(state.studentStats), selfId, false);
}

export function toggleRoomDrawer(): void {
  const state = roomService.getState();
  if (!state.roomId) {
    const pill = document.getElementById('topRoomPill');
    if (pill?.dataset.action === 'welcome-open-online') pill.click();
    return;
  }
  document.getElementById('consoleMenuPopup')?.classList.remove('open');
  document.getElementById('btnMasterConsole')?.setAttribute('aria-expanded', 'false');
  const drawer = document.getElementById(canManageRoom(state) ? 'teacherDrawerOverlay' : 'studentDrawerOverlay');
  if (drawer) {
    const nextOpen = drawer.style.display !== 'flex';
    drawer.style.display = nextOpen ? 'flex' : 'none';
    if (nextOpen) void syncPushButtonState();
  }
}

function initTeacherDrawerDrag(): void {
  const card = document.querySelector<HTMLElement>('.teacher-drawer-card');
  const header = card?.querySelector<HTMLElement>('.teacher-drawer-header');
  if (!card || !header) return;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let offsetX = 0;
  let offsetY = 0;
  header.style.cursor = 'grab';
  header.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement | null)?.closest('button')) return;
    dragging = true;
    startX = e.clientX - offsetX;
    startY = e.clientY - offsetY;
    header.style.cursor = 'grabbing';
    header.setPointerCapture?.(e.pointerId);
  });
  header.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    offsetX = e.clientX - startX;
    offsetY = e.clientY - startY;
    card.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;
  });
  const stop = () => { dragging = false; header.style.cursor = 'grab'; };
  header.addEventListener('pointerup', stop);
  header.addEventListener('pointercancel', stop);
}

export function closeTeacherDrawer(): void {
  const drawer = document.getElementById('teacherDrawerOverlay');
  if (drawer) drawer.style.display = 'none';
}

export function closeStudentDrawer(): void {
  const drawer = document.getElementById('studentDrawerOverlay');
  if (drawer) drawer.style.display = 'none';
}

function switchTab(tab: string): void {
  const ids: Record<string, string> = {
    feed: 'roomTabContentFeed',
    stats: 'roomTabContentStats',
    report: 'roomTabContentReport',
    settings: 'roomTabContentSettings',
  };
  for (const [name, id] of Object.entries(ids)) {
    const content = document.getElementById(id);
    if (content) content.style.display = name === tab ? 'block' : 'none';
    document.querySelectorAll<HTMLElement>(`[data-action="switch-room-tab"][data-tab="${name}"]`).forEach(el => {
      el.classList.toggle('active', name === tab);
      el.setAttribute('aria-selected', String(name === tab));
    });
  }
}

async function runRoomAction(element: HTMLElement | null, action: () => Promise<void>): Promise<void> {
  const button = element instanceof HTMLButtonElement ? element : null;
  if (button?.disabled) return;
  if (button) button.disabled = true;
  actionError = '';
  renderStatus(roomService.getState());
  try {
    await action();
  } catch (error) {
    actionError = error instanceof Error ? error.message : 'İşlem tamamlanamadı. Yeniden deneyin.';
  } finally {
    if (button) button.disabled = false;
    renderStatus(roomService.getState());
  }
}

async function sendAnnouncement(button: HTMLElement | null): Promise<void> {
  if (!canManageRoom(roomService.getState())) {
    if (roomService.isHost()) showInstitutionalUpgradeNotice('classroom_manage');
    return;
  }
  const input = document.getElementById('inputBroadcastMsg') as HTMLInputElement | null;
  const text = input?.value.trim();
  if (!input || !text) return;
  await runRoomAction(button, async () => {
    await roomService.broadcastAnnouncement(text);
    const st = roomService.getState();
    if (st.roomId) void sendRoomPushBroadcast(st.roomId, st.roomName || 'Sınıf Duyurusu', text);
    input.value = '';
  });
}
