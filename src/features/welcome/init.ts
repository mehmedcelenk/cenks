import { SUBJECTS, matchesSubject } from '../../data/subjects.js';
import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { consumeRecoveryTokenFromLocation } from './auth-recovery.ts';
import { canStudyLocally, enterGuestMode, isStudyGeneration } from './study-session.ts';
import { registerActions } from '../../app/actions.ts';
import { openDisplayNameEditor, closeDisplayNameEditor, copyProfileHandle, saveDisplayName, promptMissingFullNameIfNeeded } from './display-name.ts';
import { notifyStateChange, onStateChange, state, store } from '../../app/state.ts';
import type { OpenRoom } from '../../data/classroom.ts';
import { writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import {
  hideAuthModal, showAuthModal, toggleAuthMode, setAuthMode, startSignupWithIdentifier, submitAuth, handleSignOut,
  isAuthenticated, getActiveSession, syncCloudProgress, refreshInstitutionStats,
} from './auth-modal.ts';
import {
  closeProfileMenu, DEFAULT_SUBJECTS, hideWelcomePortal, renderWelcomePortal,
  setWelcomeBusy, setWelcomeProgram, showWelcomeError,
  showWelcomePortal, updateWelcomeActiveRoom, type ProgramMode,
} from './welcome-view.ts';
import {
  closeOnlineRoomModal, initOnlineRoomController, openOnlineRoomModal,
  refreshOpenRooms, submitCreateRoom, submitJoinByName, submitJoinListedRoom,
} from './online-room-controller.ts';
import { initQrLoginAutoApprove, toggleQrLoginFlow } from './qr-login.ts';
import { initArenaReport, renderArenaReport } from './arena-report.ts';
import { consumePendingOrgInviteFromUrl, initOrganizationController } from './organization-controller.ts';
import { autoRegisterFromQrIfNeeded, getPendingOnboardingCreds } from './qr-auto-signup.ts';
import { closeProfileScreen, reconcileRequiredSetup, requireResponsibleCourses } from './profile-screen.ts';

let initialized = false;
interface WelcomeSession { readonly subject: string; readonly questionId?: number; readonly programMode?: ProgramMode; }
export interface WelcomeRoomSnapshot { readonly roomId: string | null; readonly roomName: string; readonly participantCount: number; }

export interface WelcomeDependencies {
  readonly closeSubjectDrawer: () => void;
  readonly getSavedSession: () => WelcomeSession | null;
  readonly createRoom?: (roomName: string, userName?: string) => Promise<void>;
  readonly joinRoom: (target: { roomId?: string; name?: string }, userName?: string) => Promise<void>;
  readonly listOpenRooms?: () => Promise<OpenRoom[]>;
  readonly leaveRoom?: () => Promise<void>;
  readonly getRoomState?: () => WelcomeRoomSnapshot;
  readonly subscribeRoom?: (listener: (room: WelcomeRoomSnapshot) => void) => () => void;
  readonly loadSubject: (subject: string, preferredCourses?: readonly string[]) => Promise<boolean>;
  readonly openSubjectDrawer: () => void;
  readonly setUnifiedMode: (mode: 'all' | 'rematch' | 'institution') => void;
}

let dependencies: WelcomeDependencies;
let transitionPending = false;
let roomHomeScrollY: number | null = null;

async function loadProgramSubject(useResponsible = false): Promise<boolean> {
  const resp = useResponsible ? (state.responsibleCourses[state.programMode] ?? []) : [];
  const hit = resp.map(ders => SUBJECTS.find(s => matchesSubject({ ders }, s.id))).find(Boolean);
  if (hit) return dependencies.loadSubject(hit.id, resp.filter(c => matchesSubject({ ders: c }, hit.id)));
  return dependencies.loadSubject(DEFAULT_SUBJECTS[state.programMode]);
}

async function runWelcomeTransition(action: () => Promise<void>, roomAction = false): Promise<void> {
  if (transitionPending) return;
  transitionPending = true;
  setWelcomeBusy(true);
  if (!roomAction) setBusyOverlay(true, 'Yükleniyor…');
  showWelcomeError();
  const generation = state.studyGeneration;
  try {
    await action();
    if (!isStudyGeneration(generation)) showWelcomePortal();
  } catch (error) {
    if (!isStudyGeneration(generation)) return;
    console.error('[Welcome]', error);
    const message = roomAction && error instanceof Error
      ? error.message : 'Ders yüklenemedi. Bağlantını kontrol edip yeniden dene.';
    showWelcomeError(message);
    if (roomAction) throw error instanceof Error ? error : new Error(message);
  } finally {
    transitionPending = false;
    setWelcomeBusy(false);
    if (!roomAction) setBusyOverlay(false);
  }
}

function signOut(_element: HTMLElement, event: Event): Promise<void> {
  event.stopPropagation();
  closeProfileMenu();
  return runWelcomeTransition(async () => {
    await dependencies.leaveRoom?.();
    await handleSignOut();
    if (!isAuthenticated()) {
      reconcileRequiredSetup();
      closeOnlineRoomModal();
      closeProfileScreen();
    }
  }, true);
}

async function startMode(mode: 'all' | 'rematch', openDrawer = false, subjectId?: string, preferredCourses?: readonly string[]): Promise<void> {
  if (!canStudyLocally()) {
    showWelcomePortal();
    if (!state.progressReady) showWelcomeError('İlerleme taşınamadı. Tarayıcı depolamasında yer açıp yeniden deneyin.');
    return;
  }
  const requestedProgram = state.programMode;
  if (requireResponsibleCourses(() => void (state.programMode === requestedProgram
    ? startMode(mode, openDrawer, subjectId, preferredCourses) : resumeSavedSession()))) return;
  const generation = state.studyGeneration;
  await runWelcomeTransition(async () => {
    const loaded = subjectId ? await dependencies.loadSubject(subjectId, preferredCourses) : await loadProgramSubject(mode === 'rematch');
    if (!loaded) throw new Error('Ders yüklenemedi. Bağlantını kontrol edip yeniden dene.');
    if (!isStudyGeneration(generation)) return;
    dependencies.setUnifiedMode(mode);
    hideWelcomePortal();
    if (openDrawer) dependencies.openSubjectDrawer();
  });
}

async function connectToRoom(runRpc: (userName: string) => Promise<void>): Promise<void> {
  if (!isAuthenticated()) {
    showAuthModal('signin', 'Odaya katılmak için gerçek hesabınla giriş yap.');
    return;
  }
  const session = getActiveSession();
  const userName = session?.user.username?.trim() || session?.user.displayName?.trim() || 'Katılımcı';
  writeString(StorageKeys.USER_NAME, userName);
  const generation = state.studyGeneration;
  await runWelcomeTransition(async () => {
    if (!await loadProgramSubject()) throw new Error('Ders yüklenemedi. Bağlantını kontrol edip yeniden dene.');
    if (!isStudyGeneration(generation)) return;
    dependencies.setUnifiedMode('all');
    await runRpc(userName);
    if (!isStudyGeneration(generation)) return;
    hideWelcomePortal();
  }, true);
}

function returnHome(): void {
  closeOnlineRoomModal();
  closeProfileScreen();
  notifyStateChange('welcome:home');
  roomHomeScrollY = dependencies.getRoomState?.().roomId ? window.scrollY : null;
  dependencies.closeSubjectDrawer();
  showWelcomeError();
  showWelcomePortal();
}

function returnToRoom(): void {
  if (!canStudyLocally() || !dependencies.getRoomState?.().roomId) return;
  hideWelcomePortal();
  const scrollY = roomHomeScrollY;
  const generation = state.studyGeneration;
  roomHomeScrollY = null;
  if (scrollY !== null) requestAnimationFrame(() => {
    if (isStudyGeneration(generation) && dependencies.getRoomState?.().roomId) window.scrollTo({ top: scrollY, behavior: 'auto' });
  });
}

export interface WelcomeOptions { readonly autoShow?: boolean; }
export { hideWelcomePortal, showWelcomePortal } from './welcome-view.ts';

export async function resumeSavedSession(initialMode: 'all' | 'rematch' | 'institution' = 'all'): Promise<void> {
  if (requireResponsibleCourses(() => void resumeSavedSession(initialMode))) return;
  closeProfileScreen();
  if (!canStudyLocally()) { showWelcomePortal(); return; }
  const snapshot = dependencies.getSavedSession();
  const subject = !snapshot?.programMode || snapshot.programMode === state.programMode
    ? snapshot?.subject ?? DEFAULT_SUBJECTS[state.programMode] : DEFAULT_SUBJECTS[state.programMode];

  const generation = state.studyGeneration;
  await runWelcomeTransition(async () => {
    if (!await dependencies.loadSubject(subject)) throw new Error('Saved subject could not be loaded.');
    if (!isStudyGeneration(generation)) return;
    dependencies.setUnifiedMode(initialMode);
    hideWelcomePortal();
    const scheduleFrame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn: () => void) => setTimeout(fn, 0);
    scheduleFrame(() => {
      if (!isStudyGeneration(generation)) return;
      if (snapshot?.questionId !== undefined) {
        notifyStateChange('booklet:ensure-question', { qid: snapshot.questionId, scroll: true });
        return;
      }
      document.querySelector<HTMLElement>('.booklet-question')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });
}

function bindWelcomeInputs(): void {
  ['authEmailInput', 'authPasswordInput', 'authPasswordConfirmInput', 'authFirstNameInput', 'authLastNameInput', 'authUsernameInput'].forEach(id => {
    document.getElementById(id)?.addEventListener('keydown', event => {
      if (event.key === 'Enter') void submitAuth();
    });
  });
}

export function initWelcome(welcomeDependencies: WelcomeDependencies, options: WelcomeOptions = {}): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  dependencies = welcomeDependencies;
  initArenaReport();
  initQrLoginAutoApprove();
  const pendingOrgInvite = consumePendingOrgInviteFromUrl();
  initOrganizationController();
  onStateChange('study:changed', () => {
    setWelcomeProgram(state.programMode);
    renderArenaReport();
    if (!getPendingOnboardingCreds()) promptMissingFullNameIfNeeded();
    if (!state.progressReady) showWelcomeError('İlerleme taşınamadı. Tarayıcı depolamasında yer açıp yeniden deneyin.');
  });

  renderWelcomePortal({ programMode: state.programMode });
  initOnlineRoomController({
    listOpenRooms: () => dependencies.listOpenRooms ? dependencies.listOpenRooms() : Promise.resolve([]),
    getActiveRoomId: () => dependencies.getRoomState?.().roomId ?? null,
    onCreateRoom: (name) => connectToRoom(u => dependencies.createRoom ? dependencies.createRoom(name, u) : dependencies.joinRoom({ name }, u)),
    onJoinRoom: (target) => connectToRoom(u => dependencies.joinRoom(target, u)),
  });
  dependencies.subscribeRoom?.(room => {
    updateWelcomeActiveRoom(room.roomId, room.roomName, room.participantCount);
    if (!room.roomId) roomHomeScrollY = null;
  });
  if (!state.progressReady) showWelcomeError('İlerleme taşınamadı. Tarayıcı depolamasında yer açıp yeniden deneyin.');
  bindWelcomeInputs();
  onStateChange('subjects:drawer-opened', () => {
    if (!document.body.classList.contains('welcome-active') || !canStudyLocally()) return;
    if (!state.allData.length) void loadProgramSubject();
  });
  registerActions({
    'welcome-open-online': el => { closeProfileMenu(); closeProfileScreen(); openOnlineRoomModal(el); },
    'online-close-modal': () => closeOnlineRoomModal(),
    'online-refresh-rooms': () => refreshOpenRooms(),
    'online-create-room': () => submitCreateRoom(),
    'online-join-room': () => submitJoinByName(),
    'online-join-listed-room': el => submitJoinListedRoom(el.dataset.roomId || ''),
    'welcome-start-rematch': () => startMode('rematch'),
    'welcome-start-single': () => startMode('all', true),
    'welcome-open-subject': (el) => {
      const subjectId = el?.dataset.subject;
      const ders = el?.dataset.ders;
      if (subjectId) void startMode('all', false, subjectId, ders ? [ders] : undefined);
    },
    'welcome-return-room': () => returnToRoom(),
    'welcome-set-auth-forgot': () => setAuthMode('forgot'),
    'welcome-set-auth-signin': () => setAuthMode('signin'),
    'welcome-set-auth-signup': () => setAuthMode('signup'),
    'welcome-set-auth-update': () => setAuthMode('update'),
    'welcome-start-signup-with-id': () => startSignupWithIdentifier(),
    'welcome-enter-guest': () => enterGuestMode(),
    'welcome-open-auth': () => { closeProfileMenu(); closeProfileScreen(); showAuthModal('signin'); },
    'welcome-edit-name': () => openDisplayNameEditor(),
    'welcome-save-name': () => saveDisplayName(),
    'welcome-cancel-name': () => closeDisplayNameEditor(),
    'copy-profile-handle': el => copyProfileHandle(el),
    'welcome-cancel-auth': () => hideAuthModal(),
    'welcome-submit-auth': () => void submitAuth(),
    'welcome-qr-login': () => void toggleQrLoginFlow(),
    'welcome-toggle-auth-mode': () => toggleAuthMode(),
    'welcome-signout': signOut,
    'setup-signout': signOut,
    'welcome-home': () => returnHome(),
    'set-filter-mode': el => {
      closeOnlineRoomModal(); closeProfileScreen();
      const raw = el.dataset.mode;
      void resumeSavedSession(raw === 'institution' || raw === 'rematch' ? raw : 'all');
    },
    'bottom-nav-questions': () => {
      closeOnlineRoomModal(); closeProfileScreen();
      if (!document.body.classList.contains('welcome-active') && !document.body.classList.contains('profile-active')) {
        dependencies.setUnifiedMode('all');
        return;
      }
      document.getElementById('btnUnifiedTrigger')?.click();
      if (!requireResponsibleCourses(() => void resumeSavedSession())) {
        if (dependencies.getRoomState?.().roomId && state.allData.length > 0) returnToRoom();
        else void resumeSavedSession();
      }
    },
  });

  const generation = state.studyGeneration;
  if (consumeRecoveryTokenFromLocation()) {
    showAuthModal('reset', 'Yeni şifrenizi belirleyin.');
  } else if (!isAuthenticated() || (!dependencies.getRoomState?.().roomId && options.autoShow !== false)) {
    showWelcomePortal();
    if (!isAuthenticated()) {
      void autoRegisterFromQrIfNeeded().then(ok => {
        if (ok) requireResponsibleCourses();
        else if (pendingOrgInvite && !isAuthenticated()) showAuthModal('signin', 'Kuruma katılmak için hesabınla giriş yap veya kayıt ol.');
      });
    } else {
      requireResponsibleCourses();
      void syncCloudProgress().then(reconcileRequiredSetup).then(() => { if (isStudyGeneration(generation)) reconcileRequiredSetup(); });
    }
  } else {
    requireResponsibleCourses(() => void resumeSavedSession());
    hideWelcomePortal();
    void syncCloudProgress().then(reconcileRequiredSetup).finally(() => {
      if (isStudyGeneration(generation) && !document.body.classList.contains('setup-required-active')) void resumeSavedSession();
    });
  }
  void refreshInstitutionStats();
}
