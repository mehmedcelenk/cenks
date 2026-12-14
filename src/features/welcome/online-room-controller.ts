import { dismissTransientOverlays } from '../../app/screen-guard.ts';
import { onStateChange, state } from '../../app/state.ts';
import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { getActiveSession, isGuest, isStudyGeneration } from './study-session.ts';
import { renderOrganizationCardSection } from './organization-card-view.ts';
import { getOrganizationCardState } from './organization-controller.ts';
import { searchOrganizations, type OrganizationSearchItem } from '../../data/organization-requests.ts';
import type { OpenRoom } from '../../data/classroom.ts';
import { isAuthenticated, showAuthModal } from './auth-modal.ts';
import {
  ensureOnlineRoomModal,
  getOnlineRoomInputValue,
  renderOnlineRoomModal,
  setOnlineRoomModalOpen,
  type OnlineRoomRenderState,
} from './online-room-view.ts';

export interface OnlineRoomActions {
  readonly listOpenRooms: () => Promise<OpenRoom[]>;
  readonly getActiveRoomId?: () => string | null;
  readonly onCreateRoom: (name: string) => Promise<void>;
  readonly onJoinRoom: (target: { roomId?: string; name?: string }) => Promise<void>;
}

let initialized = false;
let controllerActions: OnlineRoomActions | null = null;
let lastTrigger: HTMLElement | null = null;
let listGeneration = 0;

const modalState: OnlineRoomRenderState & {
  loading: boolean;
  listError: string;
  actionError: string;
  rooms: OpenRoom[];
  pendingAction: 'create' | 'join' | null;
} = {
  loading: false,
  listError: '',
  actionError: '',
  rooms: [],
  pendingAction: null,
};

function render(): void {
  renderOnlineRoomModal({ ...modalState, activeRoomId: controllerActions?.getActiveRoomId?.() ?? null });
  if (typeof document !== 'undefined') {
    document.dispatchEvent?.(new CustomEvent('online-room:rooms-updated', { detail: modalState.rooms }));
  }
}

let availableOrgs: OrganizationSearchItem[] = [];

function renderOrganization(): void {
  if (typeof document === 'undefined') return;
  const section = document.getElementById('onlineOrgSection');
  if (!section) return;
  const ui = getOrganizationCardState();
  const mergedUi = (!state.organization && (!ui.searchResults || ui.searchResults.length === 0) && availableOrgs.length > 0)
    ? { ...ui, searchResults: availableOrgs }
    : ui;
  section.innerHTML = renderOrganizationCardSection(state.organization, mergedUi, !isGuest() && Boolean(getActiveSession()));
}

async function loadAvailableOrgsIfNeeded(): Promise<void> {
  if (state.organization || isGuest()) return;
  const session = getActiveSession();
  if (!session) return;
  try {
    availableOrgs = await searchOrganizations(session, '');
    renderOrganization();
  } catch { /* ignore */ }
}

export function initOnlineRoomController(actions: OnlineRoomActions): void {
  controllerActions = actions;
  if (initialized) return;
  const modal = ensureOnlineRoomModal();
  if (!modal) return;
  initialized = true;
  onStateChange('organization:changed', () => { if (!modal.hidden) renderOrganization(); });
  onStateChange('classroom:rooms-changed', () => { if (!modal.hidden) void refreshOpenRooms(); });
  onStateChange('welcome:home', closeOnlineRoomModal);
  onStateChange('study:changed', closeOnlineRoomModal);
  onStateChange('booklet:refresh', closeOnlineRoomModal);
  document.addEventListener?.('profile-screen:opening', closeOnlineRoomModal);
  const input = document.getElementById('onlineRoomNameInput');
  const syncRoomButtons = () => {
    const btns = document.getElementById('onlineRoomButtons');
    if (btns) btns.hidden = getOnlineRoomInputValue().length === 0;
  };
  syncRoomButtons();
  input?.addEventListener('input', () => {
    syncRoomButtons();
    if (modalState.actionError) {
      modalState.actionError = '';
      render();
    }
  });
  input?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void submitJoinByName();
    }
  });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeOnlineRoomModal();
    }
  });
}

export async function refreshOpenRooms(): Promise<void> {
  if (!controllerActions) return;
  const gen = ++listGeneration;
  modalState.loading = true;
  modalState.listError = '';
  render();
  try {
    const rooms = await controllerActions.listOpenRooms();
    if (gen !== listGeneration) return;
    modalState.rooms = rooms;
  } catch (error) {
    if (gen !== listGeneration) return;
    modalState.listError = error instanceof Error ? error.message : 'Odalar yüklenemedi.';
  } finally {
    if (gen === listGeneration) {
      modalState.loading = false;
      render();
    }
  }
}

export function openOnlineRoomModal(trigger?: HTMLElement | null): void {
  if (!isAuthenticated()) {
    showAuthModal('signin', 'Çevrim içi odaları görmek ve katılmak için giriş yap.');
    return;
  }
  lastTrigger = trigger ?? (typeof document !== 'undefined' ? document.activeElement as HTMLElement | null : null);
  modalState.actionError = '';
  modalState.pendingAction = null;
  dismissTransientOverlays();
  const profileEl = document.getElementById('profileScreen');
  if (profileEl && !document.body.classList.contains('setup-required-active')) {
    profileEl.hidden = true;
    document.body.classList.remove('profile-active');
  }
  document.body.classList.add('online-screen-active');
  setOnlineRoomModalOpen(true);
  renderOrganization();
  void loadAvailableOrgsIfNeeded();
  render();
  document.dispatchEvent?.(new CustomEvent('online-room:opened'));
  window.scrollTo({ top: 0, behavior: 'auto' });
  void refreshOpenRooms();
}

export function closeOnlineRoomModal(): void {
  listGeneration++;
  modalState.pendingAction = null;
  modalState.actionError = '';
  setOnlineRoomModalOpen(false);
  if (typeof document !== 'undefined') document.body.classList.remove('online-screen-active');
  lastTrigger?.focus?.();
  lastTrigger = null;
}

async function runRoomSubmit(mode: 'create' | 'join', task: () => Promise<void>): Promise<void> {
  if (!controllerActions || modalState.pendingAction) return;
  const generation = state.studyGeneration;
  modalState.pendingAction = mode;
  modalState.actionError = '';
  setBusyOverlay(true, mode === 'create' ? 'Sınıf kuruluyor…' : 'Sınıfa katılınıyor…');
  render();
  try {
    await task();
    if (!isStudyGeneration(generation)) return;
    lastTrigger = null;
    closeOnlineRoomModal();
  } catch (error) {
    if (!isStudyGeneration(generation)) return;
    modalState.actionError = error instanceof Error ? error.message : 'İşlem tamamlanamadı.';
    void refreshOpenRooms();
  } finally {
    setBusyOverlay(false);
    if (isStudyGeneration(generation)) {
      modalState.pendingAction = null;
      render();
    } else {
      modalState.pendingAction = null;
    }
  }
}

export async function submitCreateRoom(): Promise<void> {
  const name = getOnlineRoomInputValue();
  if (!name) {
    modalState.actionError = 'Kurmak istediğin oda adını yaz.';
    render();
    document.getElementById('onlineRoomNameInput')?.focus?.();
    return;
  }
  await runRoomSubmit('create', () => controllerActions!.onCreateRoom(name));
}

export async function submitJoinByName(): Promise<void> {
  const name = getOnlineRoomInputValue();
  if (!name) {
    modalState.actionError = 'Katılmak istediğin oda adını yaz veya listeden bir oda seç.';
    render();
    document.getElementById('onlineRoomNameInput')?.focus?.();
    return;
  }
  await runRoomSubmit('join', () => controllerActions!.onJoinRoom({ name }));
}

export async function submitJoinListedRoom(roomId: string): Promise<void> {
  if (!roomId) return;
  if (controllerActions?.getActiveRoomId?.() === roomId) {
    document.getElementById('onlineActiveRoomSlot')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  await runRoomSubmit('join', () => controllerActions!.onJoinRoom({ roomId }));
}
