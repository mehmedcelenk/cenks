import { state, store, notifyStateChange, onStateChange } from '../../app/state.ts';
import { readJson, readString, writeJson, writeString, readSessionJson, writeSessionJson,
  removeSession, migrateLegacyProgress } from '../../app/storage.ts';
import { StorageKeys, type ProgressOwner } from '../../shared/storage-keys.ts';
import type { AuthSession } from '../../data/supabase-auth.ts';
import { isResponsibleCoursesMap } from '../../data/progress-validation.ts';
import { loadSavedChoices } from '../answers/storage.ts';
import { loadSessionSnapshot } from '../booklet/resume.ts';
import { readCachedOrganization, syncInstitutionalStaffBodyClass } from './organization-cache.ts';
import { isInstitutionalStaff } from '../../shared/entitlements.ts';

function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<AuthSession>;
  return typeof s.accessToken === 'string' && s.accessToken.length > 0
    && typeof s.refreshToken === 'string' && !!s.user
    && typeof s.user.id === 'string' && s.user.id.length > 0;
}

function storedSession(): AuthSession | null {
  return readJson<AuthSession | null>(StorageKeys.AUTH_SESSION, isAuthSession, null)
    ?? readSessionJson<AuthSession>(StorageKeys.AUTH_SESSION, isAuthSession);
}

function readQuestionIds(key: typeof StorageKeys.STARRED_QUESTIONS | typeof StorageKeys.REMATCH_QUESTIONS): number[] {
  const ids = readJson<unknown[]>(key, Array.isArray, []);
  return ids.filter((id): id is number => Number.isSafeInteger(id));
}

function hydrateProgress(): void {
  const cachedOrg = readCachedOrganization();
  store.setOrganization(cachedOrg);
  syncInstitutionalStaffBodyClass(cachedOrg);
  const isStaff = isInstitutionalStaff(cachedOrg);
  loadSavedChoices();
  store.setStarredQuestionIds(readQuestionIds(StorageKeys.STARRED_QUESTIONS), false);
  store.setRematchQuestionIds(isStaff ? [] : readQuestionIds(StorageKeys.REMATCH_QUESTIONS), false);
  const streak = isStaff ? 0 : Number(readString(StorageKeys.WATER_STREAK));
  store.setWaterStreak(Number.isFinite(streak) ? streak : 0, false);
  store.setResponsibleCourses(isStaff ? {} : readJson(StorageKeys.RESPONSIBLE_COURSES, isResponsibleCoursesMap, {}), false);
  store.setProgramMode(loadSessionSnapshot()?.programMode ?? 'AOIHL');
}

function activate(owner: ProgressOwner, force = false, ready = true): void {
  if (!force && state.progressOwner === owner && state.progressReady === ready) return;
  // Startup must preserve the saved room tab until its normal restore step.
  if (state.progressOwner !== 'legacy') notifyStateChange('auth:signout');
  store.setProgressOwner(owner, ready);
  hydrateProgress();
  notifyStateChange('study:changed');
  notifyStateChange('booklet:refresh');
}

function saveMode(mode: 'guest' | 'account' | 'locked'): void {
  writeString(StorageKeys.STUDY_MODE, mode);
  writeSessionJson(StorageKeys.STUDY_MODE, mode);
}

export function initializeStudySession(): void {
  const isMode = (v: unknown): v is string => typeof v === 'string';
  const mode = readSessionJson(StorageKeys.STUDY_MODE, isMode) ?? readString(StorageKeys.STUDY_MODE);
  const session = storedSession();
  if (mode === 'guest') {
    // Pin this tab, including after reload, when another tab signs in.
    writeSessionJson(StorageKeys.STUDY_MODE, 'guest');
    activate('guest');
  } else if (session) {
    activate(`account:${session.user.id}`, false, migrateLegacyProgress(session.user.id));
  } else activate('locked');
}

export function getActiveSession(): AuthSession | null {
  if (state.progressOwner === 'guest' || state.progressOwner === 'locked') return null;
  const session = storedSession();
  if (state.progressOwner !== 'legacy') {
    const owner = session ? `account:${session.user.id}` as const : 'locked';
    if (owner !== state.progressOwner) {
      activate(owner, false, session ? migrateLegacyProgress(session.user.id) : true);
    } else if (session && !state.progressReady && migrateLegacyProgress(session.user.id)) {
      activate(owner, true);
    }
  }
  return session;
}

onStateChange('study:reconcile', () => { getActiveSession(); });

export function saveActiveSession(session: AuthSession | null, remember?: boolean): void {
  if (session && !isAuthSession(session)) return;
  if (session) {
    const keepPersistent = remember ?? (readSessionJson<AuthSession>(StorageKeys.AUTH_SESSION, isAuthSession) === null);
    if (keepPersistent) {
      writeJson(StorageKeys.AUTH_SESSION, session);
      removeSession(StorageKeys.AUTH_SESSION);
    } else {
      writeSessionJson(StorageKeys.AUTH_SESSION, session);
      writeString(StorageKeys.AUTH_SESSION, '');
    }
    const ready = migrateLegacyProgress(session.user.id);
    saveMode('account');
    activate(`account:${session.user.id}`, false, ready);
  } else {
    writeString(StorageKeys.AUTH_SESSION, '');
    removeSession(StorageKeys.AUTH_SESSION);
    saveMode('locked');
    activate('locked');
  }
}

/** Profil adı/ID güncellendiğinde oturumu kalıcı saklar ve tüm arayüze anında yansıtır. */
export function applyUpdatedUserProfile(session: AuthSession, patch: { username?: string; displayName?: string }): void {
  const nextUser = {
    ...session.user,
    username: patch.username ?? session.user.username,
    displayName: patch.displayName ?? session.user.displayName,
  };
  saveActiveSession({ ...session, user: nextUser });
  writeString(StorageKeys.USER_NAME, nextUser.displayName || nextUser.username || '');
  if (typeof document !== 'undefined') document.dispatchEvent?.(new CustomEvent('auth:profile-updated'));
}

export function enterGuestMode(): void {
  saveMode('guest');
  activate('guest', true);
}

export function isAuthenticated(): boolean { return getActiveSession() !== null; }
export function isGuest(): boolean { return state.progressOwner === 'guest'; }
export function canStudyLocally(): boolean {
  const hasAccess = isGuest() || isAuthenticated();
  return state.progressReady && hasAccess;
}

/** Reconcile shared account changes before comparing async operation ownership. */
export function isStudyGeneration(generation: number): boolean {
  getActiveSession();
  return generation === state.studyGeneration && state.progressReady;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key !== StorageKeys.AUTH_SESSION || isGuest()) return;
    // Account tabs follow the shared session. Guest tabs keep their local workspace.
    const session = storedSession();
    activate(session ? `account:${session.user.id}` : 'locked', false,
      session ? migrateLegacyProgress(session.user.id) : true);
  });
}
