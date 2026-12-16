import { registerActions } from '../../app/actions.ts';
import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { showInstitutionalUpgradeNotice } from '../../app/institutional-notice.ts';
import { notifyStateChange, onStateChange, state } from '../../app/state.ts';
import { readSessionJson, removeSession, writeSessionJson } from '../../app/storage.ts';
import { fetchMyOrganization, fetchOrganizationMembers, joinOrganizationByCode, leaveOrganization, setOrganizationMemberNameLock, setOrganizationMemberRole } from '../../data/organization.ts';
import { normalizeInviteCode, validateInviteCode, type OrganizationRole } from '../../shared/entitlements.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { ensureFreshSession } from './cloud-sync.ts';
import { getActiveSession, isStudyGeneration } from './study-session.ts';
import { fetchOrganizationJoinRequests } from '../../data/organization-requests.ts';
import { closeOrganizationQrDialog, showOrganizationQrDialog } from './organization-qr.ts';
import { createOrgRequestHandlers } from './organization-requests-controller.ts';
import { applyOrganizationState } from './organization-cache.ts';
import type { OrganizationCardUiState, OrganizationMemberFilter } from './organization-card-view.ts';

let initialized = false;
let hydrateFlight: { generation: number; promise: Promise<void> } | null = null;
let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
let statusResetTimer: ReturnType<typeof setTimeout> | null = null;

function supportsNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

function createInitialUiState(): OrganizationCardUiState {
  return {
    busy: false,
    error: '',
    copied: false,
    members: [],
    membersLoading: false,
    memberFilter: 'all',
    confirmRoleChange: null,
    statusMessage: '',
    canShare: supportsNativeShare(),
  };
}

let uiState: OrganizationCardUiState = createInitialUiState();

export function getOrganizationCardState(): OrganizationCardUiState {
  return uiState;
}

function setUiState(patch: Partial<OrganizationCardUiState>, notify = true): void {
  if (typeof patch.busy === 'boolean') setBusyOverlay(patch.busy, 'İşleniyor…');
  uiState = { ...uiState, ...patch };
  if (notify) notifyStateChange('organization:changed');
}

function flashStatus(message: string): void {
  if (statusResetTimer) clearTimeout(statusResetTimer);
  setUiState({ statusMessage: message, error: '' });
  statusResetTimer = setTimeout(() => {
    statusResetTimer = null;
    setUiState({ statusMessage: '' });
  }, 2600);
}

function resetUiState(notify = true): void {
  if (copyResetTimer) { clearTimeout(copyResetTimer); copyResetTimer = null; }
  if (statusResetTimer) { clearTimeout(statusResetTimer); statusResetTimer = null; }
  uiState = createInitialUiState();
  if (notify) notifyStateChange('organization:changed');
}

/** Davet kodundan paylaşılabilir kurum katılım URL'si üretir. */
export function buildOrganizationInviteUrl(inviteCode: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}/?kurum=${encodeURIComponent(normalizeInviteCode(inviteCode))}`;
}

/** URL'deki `?kurum=KOD` davet parametresini geçici oturuma alıp adres çubuğunu temizler. */
export function consumePendingOrgInviteFromUrl(): string | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  const url = new URL(window.location.href);
  const raw = url.searchParams.get('kurum');
  if (!raw) return null;
  url.searchParams.delete('kurum');
  const nextUrl = `${url.pathname}${url.search}${url.hash}` || '/';
  window.history?.replaceState?.(null, '', nextUrl);
  const clean = normalizeInviteCode(raw);
  if (validateInviteCode(clean) !== null) return null;
  writeSessionJson(StorageKeys.PENDING_ORG_INVITE, clean);
  return clean;
}

async function loadOwnerMembers(generation: number): Promise<void> {
  if (state.organization?.role !== 'owner') {
    if (uiState.members.length > 0 || uiState.membersLoading) {
      setUiState({ members: [], membersLoading: false, confirmRoleChange: null });
    }
    return;
  }
  setUiState({ membersLoading: true });
  const fresh = await ensureFreshSession();
  if (!fresh || !isStudyGeneration(generation) || state.organization?.role !== 'owner') {
    if (isStudyGeneration(generation)) setUiState({ membersLoading: false });
    return;
  }
  const [res, reqs] = await Promise.all([fetchOrganizationMembers(fresh), fetchOrganizationJoinRequests(fresh)]);
  if (!isStudyGeneration(generation)) return;
  if (res.data) setUiState({ members: res.data, joinRequests: reqs, membersLoading: false });
  else setUiState({ membersLoading: false, joinRequests: reqs, error: res.error || '' });
}

/** Oturumdaki kullanıcının kurumunu yükler; bekleyen davet linki varsa otomatik katılır. */
export function hydrateOrganization(): Promise<void> {
  const session = getActiveSession();
  if (!session) {
    applyOrganizationState(null, false);
    resetUiState();
    return Promise.resolve();
  }
  const generation = state.studyGeneration;
  if (hydrateFlight?.generation === generation) return hydrateFlight.promise;
  const promise = (async () => {
    const fresh = await ensureFreshSession();
    if (!fresh || !isStudyGeneration(generation)) return;

    const pendingCode = readSessionJson(
      StorageKeys.PENDING_ORG_INVITE,
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
    if (pendingCode) {
      removeSession(StorageKeys.PENDING_ORG_INVITE);
      const joined = await joinOrganizationByCode(fresh, pendingCode);
      if (!isStudyGeneration(generation)) return;
      if (joined.data) {
        applyOrganizationState(joined.data);
        notifyStateChange('organization:changed');
        await loadOwnerMembers(generation);
        return;
      }
      if (joined.error) setUiState({ error: joined.error });
    }

    const result = await fetchMyOrganization(fresh);
    if (!isStudyGeneration(generation)) return;
    if (!result.error) {
      applyOrganizationState(result.data);
      notifyStateChange('organization:changed');
      await loadOwnerMembers(generation);
    }
  })().finally(() => {
    if (hydrateFlight?.promise === promise) hydrateFlight = null;
  });
  hydrateFlight = { generation, promise };
  return promise;
}

function parseRole(raw: string | undefined): OrganizationRole | null {
  return raw === 'owner' || raw === 'teacher' || raw === 'student' ? raw : null;
}

async function applyMemberRoleChange(userId: string, nextRole: OrganizationRole): Promise<void> {
  if (uiState.busy || state.organization?.role !== 'owner') return;
  const generation = state.studyGeneration;
  setUiState({ busy: true, error: '', confirmRoleChange: null });
  try {
    const session = await ensureFreshSession();
    if (!isStudyGeneration(generation)) return;
    if (!session) { setUiState({ busy: false, error: 'Oturumunuz sona erdi. Lütfen yeniden giriş yapın.' }); return; }
    const res = await setOrganizationMemberRole(session, userId, nextRole);
    if (!isStudyGeneration(generation)) return;
    if (res.error) { setUiState({ busy: false, error: res.error }); return; }
    setUiState({ busy: false, members: uiState.members.map(m => (m.userId === userId ? { ...m, role: nextRole } : m)), error: '' });
    flashStatus('Üye rolü güncellendi.');
    if (session.user.id === userId) void hydrateOrganization();
  } catch {
    if (isStudyGeneration(generation)) setUiState({ busy: false, error: 'Üye rolü güncellenemedi.' });
  }
}

function handleRequestRoleChange(el: HTMLElement): void {
  if (uiState.busy || state.organization?.role !== 'owner') return;
  const userId = el.dataset.userId || '';
  const nextRole = parseRole(el.dataset.nextRole);
  if (!userId || !nextRole) return;
  setUiState({ confirmRoleChange: { userId, nextRole }, error: '' });
}

async function handleLeaveOrganization(): Promise<void> {
  if (uiState.busy || !state.organization) return;
  const generation = state.studyGeneration;
  setUiState({ busy: true, error: '' });
  try {
    const session = await ensureFreshSession();
    if (!isStudyGeneration(generation)) return;
    if (!session) {
      setUiState({ busy: false, error: 'Oturumunuz sona erdi. Lütfen yeniden giriş yapın.' });
      return;
    }
    const result = await leaveOrganization(session);
    if (!isStudyGeneration(generation)) return;
    if (result.error) {
      setUiState({ busy: false, error: result.error });
      return;
    }
    applyOrganizationState(null);
    resetUiState();
  } catch {
    if (isStudyGeneration(generation)) setUiState({ busy: false, error: 'Kurumdan ayrılınamadı.' });
  }
}

async function handleCopyInviteLink(): Promise<void> {
  const code = state.organization?.inviteCode;
  if (!code || typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return;
  }
  const url = buildOrganizationInviteUrl(code, window.location.origin);
  try {
    await navigator.clipboard.writeText(url);
    if (copyResetTimer) clearTimeout(copyResetTimer);
    setUiState({ copied: true, error: '' });
    copyResetTimer = setTimeout(() => {
      copyResetTimer = null;
      setUiState({ copied: false });
    }, 1800);
  } catch {
    setUiState({ error: 'Davet linki kopyalanamadı.' });
  }
}

async function handleShareInviteLink(): Promise<void> {
  const code = state.organization?.inviteCode;
  const orgName = state.organization?.name || 'Kurum';
  if (!code || typeof window === 'undefined') return;
  const url = buildOrganizationInviteUrl(code, window.location.origin);
  if (supportsNativeShare()) {
    try {
      await navigator.share({ title: `${orgName} Davet Linki`, text: `${orgName} kurumuna katıl:`, url });
      return;
    } catch {
      return;
    }
  }
  await handleCopyInviteLink();
}

function handleFilterMembers(el: HTMLElement): void {
  const raw = el.dataset.filter;
  const filter: OrganizationMemberFilter = raw === 'staff' || raw === 'student' ? raw : 'all';
  setUiState({ memberFilter: filter, confirmRoleChange: null });
}

/** Çevrim içi ekranındaki Kurum kartı aksiyonlarını ve davet linki dinleyicilerini başlatır. */
export function initOrganizationController(): void {
  if (initialized) return;
  initialized = true;

  onStateChange('study:changed', () => {
    closeOrganizationQrDialog();
    resetUiState(true);
    void hydrateOrganization();
  });
  onStateChange('organization:changed', () => { if (!state.organization) closeOrganizationQrDialog(); });

  const reqHandlers = createOrgRequestHandlers({
    getUiState: () => uiState,
    setUiState,
    flashStatus,
    reloadMembers: () => { void loadOwnerMembers(state.studyGeneration); },
  });

  registerActions({
    'org-open-upgrade': (el) => showInstitutionalUpgradeNotice(el?.dataset.source === 'welcome' ? 'welcome' : 'profile'),
    'org-copy-link': () => { void handleCopyInviteLink(); },
    'org-show-qr': () => { const org = state.organization; if (org?.inviteCode && typeof window !== 'undefined') void showOrganizationQrDialog(org.name, buildOrganizationInviteUrl(org.inviteCode, window.location.origin)); },
    'org-share-link': () => { void handleShareInviteLink(); },
    'org-leave': () => { void handleLeaveOrganization(); },
    'org-filter-members': (el) => { handleFilterMembers(el); },
    'org-send-join-request': (el) => { void reqHandlers.sendJoinRequest(el.dataset.orgId || ''); },
    'org-add-member': () => { void reqHandlers.addMemberByUsername(); },
    'org-toggle-inline': (el) => { const p = el.dataset.panel; if (p === 'start-room' || p === 'add-member') reqHandlers.toggleInlinePanel(p); },
    'org-toggle-members': () => { reqHandlers.toggleMembers(); },
    'org-open-role-toggle': (el) => { reqHandlers.openRoleToggle(el.dataset.userId || ''); },
    'org-approve-request': (el) => { void reqHandlers.resolveJoinRequest(el.dataset.requestId || '', true); },
    'org-reject-request': (el) => { void reqHandlers.resolveJoinRequest(el.dataset.requestId || '', false); },
    'org-toggle-member-role': (el) => { const uid = el.dataset.userId || ''; const role = parseRole(el.dataset.nextRole); if (uid && role) { void applyMemberRoleChange(uid, role); reqHandlers.scheduleRoleToggleClose(); } },
    'org-toggle-name-lock': async (el) => {
      const uid = el.dataset.userId || ''; const nextLocked = el.dataset.locked !== '1'; const session = uid ? await ensureFreshSession() : null; if (!session) return;
      const res = await setOrganizationMemberNameLock(session, uid, nextLocked);
      if (res.error) { setUiState({ error: res.error }); return; }
      setUiState({ members: uiState.members.map(m => (m.userId === uid ? { ...m, nameLocked: nextLocked } : m)), error: '' });
      flashStatus(nextLocked ? 'Ad Soyad kilitlendi.' : 'Ad Soyad kilidi açıldı.');
    },
    'org-request-role-change': (el) => { handleRequestRoleChange(el); },
    'org-confirm-role-change': () => { const p = uiState.confirmRoleChange; if (p) void applyMemberRoleChange(p.userId, p.nextRole); },
    'org-cancel-role-change': () => { setUiState({ confirmRoleChange: null }); },
  });

  reqHandlers.attachSearchInput();
  void hydrateOrganization();
}
