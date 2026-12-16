import { applyAuthModeUi, type AuthMode, type SigninStep } from './auth-modal-ui.ts';
import { getPendingRecoveryToken } from './auth-recovery.ts';
import { onStateChange } from '../../app/state.ts';
import { setPendingOrgTeacher } from './org-teacher-login.ts';
import { registerAuthUiProvider } from '../../app/auth-bridge.ts';
import { canStudyLocally, isGuest } from './study-session.ts';
import { getActiveSession, isAuthenticated, handleSignOut as baseHandleSignOut } from './cloud-sync.ts';
import { executeAuthSubmission } from './auth-submit.ts';

export * from './cloud-sync.ts';

export async function handleSignOut(): Promise<void> {
  await baseHandleSignOut();
  updateAuthUiState();
}

export function requireAuth(onAuthenticated: () => void, promptMessage?: string): void {
  if (isAuthenticated()) {
    onAuthenticated();
    return;
  }
  showAuthModal('signin', promptMessage || 'Bu özelliği kullanmak için lütfen oturum açın.');
}

let authMode: AuthMode = 'signin';
let signinStep: SigninStep = 'identifier';

function bindIdentifierReset(): void {
  const emailInput = document.getElementById('authEmailInput') as HTMLInputElement | null;
  if (!emailInput || !emailInput.dataset || emailInput.dataset.stepBound === '1') return;
  emailInput.dataset.stepBound = '1';
  emailInput.addEventListener('input', () => {
    const prompt = document.getElementById('authNotFoundPrompt');
    if (prompt) prompt.hidden = true;
    const inlineGo = document.getElementById('btnAuthContinueInline');
    if (authMode === 'signin' && signinStep === 'password') {
      signinStep = 'identifier';
      setAuthMode('signin');
    } else if (inlineGo && authMode === 'signin') {
      inlineGo.hidden = !emailInput.value.trim();
    }
  });
}

export function setAuthMode(mode: AuthMode, keepStep = false): void {
  authMode = mode;
  if (mode !== 'signin' || !keepStep) { signinStep = 'identifier'; setPendingOrgTeacher(null); }
  if (typeof document === 'undefined') return;
  bindIdentifierReset();
  applyAuthModeUi(mode, signinStep);
}

export function startSignupWithIdentifier(): void {
  const raw = (document.getElementById('authEmailInput') as HTMLInputElement | null)?.value.trim() || '';
  const userInput = document.getElementById('authUsernameInput') as HTMLInputElement | null;
  if (userInput && raw) userInput.value = raw.toLowerCase();
  setAuthMode('signup');
}

export function showAuthModal(mode: AuthMode = 'signin', notice = ''): void {
  setAuthMode(mode);
  if (typeof document === 'undefined') return;
  if (notice) {
    const noticeEl = document.getElementById('authNoticeText');
    if (noticeEl) noticeEl.textContent = notice;
  }
  const authSection = document.getElementById('welcomeAuthSection');
  const mainSection = document.getElementById('welcomeMainSection');
  if (authSection) authSection.hidden = false;
  if (mainSection) mainSection.hidden = true;
  const portal = document.getElementById('welcomePortal');
  if (portal) {
    portal.hidden = false;
    portal.setAttribute('aria-hidden', 'false');
  }
  document.body.classList.add('welcome-active', 'auth-gate-active');
  document.getElementById(mode === 'signup' ? 'authUsernameInput' : mode === 'reset' ? 'authPasswordInput' : 'authEmailInput')?.focus();
}

export function hideAuthModal(): void {
  if (!canStudyLocally()) return;
  updateAuthUiState();
}

export function toggleAuthMode(): void {
  setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
}

let isSubmitting = false;

export async function submitAuth(): Promise<void> {
  if (isSubmitting) return;
  isSubmitting = true;
  try {
    await executeAuthSubmission({
      getAuthMode: () => authMode,
      getSigninStep: () => signinStep,
      setSigninStep: (step) => { signinStep = step; },
      setAuthMode,
      hideAuthModal,
      updateAuthUiState,
    });
  } finally {
    isSubmitting = false;
  }
}

export function updateAuthUiState(): void {
  if (typeof document === 'undefined') return;
  const session = getActiveSession();
  const authSection = document.getElementById('welcomeAuthSection');
  const mainSection = document.getElementById('welcomeMainSection');
  const userDisplay = document.getElementById('authUserNameDisplay');

  const guest = isGuest();
  const trigger = document.getElementById('welcomeAuthTrigger');
  trigger?.classList.toggle('is-authenticated', Boolean(session));
  document.querySelectorAll('.auth-status-dot').forEach(el => el.classList.toggle('is-online', Boolean(session)));
  const recovering = Boolean(getPendingRecoveryToken()) && authMode === 'reset';
  if (authSection) authSection.hidden = !recovering && (Boolean(session) || guest);
  if (mainSection) mainSection.hidden = recovering || (!session && !guest);
  if (!session && !guest) document.body?.classList?.add('auth-gate-active');
  else document.body?.classList?.remove('auth-gate-active');
  if (userDisplay && !session && !guest) userDisplay.textContent = 'Kullanıcı';
  if (userDisplay && guest) userDisplay.textContent = 'Misafir';
  document.querySelectorAll<HTMLElement>('[data-guest-notice]').forEach(el => { el.hidden = !guest; });
  document.querySelectorAll<HTMLElement>('[data-account-only]').forEach(el => { el.hidden = !session; });
  document.querySelectorAll<HTMLElement>('[data-guest-only]').forEach(el => { el.hidden = !guest; });
  if (userDisplay && session) {
    userDisplay.textContent = session.user.displayName || session.user.username || session.user.email || 'Kullanıcı';
  }
  if (!session && !getPendingRecoveryToken() && authMode !== 'reset' && authMode !== 'forgot') setAuthMode('signin');
}

onStateChange('auth:expired', () => {
  updateAuthUiState();
});

onStateChange('study:changed', () => {
  updateAuthUiState();
  if (typeof document === 'undefined') return;
  const portal = document.getElementById('welcomePortal');
  if (portal) {
    portal.hidden = false;
    portal.setAttribute('aria-hidden', 'false');
  }
  document.body.classList.add('welcome-active');
});

registerAuthUiProvider({ isAuthenticated, showAuthModal });
if (typeof document !== 'undefined') document.addEventListener?.('auth:profile-updated', () => updateAuthUiState());
