import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { applyAuthModeUi, submitAccountUpdate, type AuthMode, type SigninStep } from './auth-modal-ui.ts';
import { getPendingRecoveryToken, submitRecovery } from './auth-recovery.ts';
import { reconcileRequiredSetup, requireResponsibleCourses } from './profile-screen.ts';
import { state, onStateChange } from '../../app/state.ts';
import { checkOrgTeacherCode, completeOrgTeacherSignin, getPendingOrgTeacher, setPendingOrgTeacher } from './org-teacher-login.ts';
import { registerAuthUiProvider } from '../../app/auth-bridge.ts';
import { canStudyLocally, isGuest, isStudyGeneration } from './study-session.ts';
import { writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { formatUserIdentity, STRICT_USERNAME_RE } from '../../shared/user-identity.ts';
import { signInWithEmail, signUpWithEmail, checkUsernameAvailable, checkIdentifierExists } from '../../data/supabase-auth.ts';
import { getActiveSession, saveActiveSession, isAuthenticated, syncCloudProgress, handleSignOut as baseHandleSignOut } from './cloud-sync.ts';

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
  if (authMode === 'forgot' || authMode === 'reset') {
    isSubmitting = true; setBusyOverlay(true, 'İşleniyor…');
    try { await submitRecovery(authMode, () => setAuthMode('signin')); } finally { isSubmitting = false; setBusyOverlay(false); }
    return;
  }
  if (authMode === 'update') {
    isSubmitting = true; setBusyOverlay(true, 'Güncelleniyor…');
    try { await submitAccountUpdate(() => setAuthMode('signin')); } finally { isSubmitting = false; setBusyOverlay(false); }
    return;
  }
  getActiveSession();
  const generation = state.studyGeneration;
  const emailInput = document.getElementById('authEmailInput') as HTMLInputElement | null;
  const passInput = document.getElementById('authPasswordInput') as HTMLInputElement | null;
  const firstInput = document.getElementById('authFirstNameInput') as HTMLInputElement | null;
  const lastInput = document.getElementById('authLastNameInput') as HTMLInputElement | null;
  const userInput = document.getElementById('authUsernameInput') as HTMLInputElement | null;
  const passConfirmInput = document.getElementById('authPasswordConfirmInput') as HTMLInputElement | null;
  const errorEl = document.getElementById('authDialogError');
  const noticeEl = document.getElementById('authNoticeText');
  const submitBtn = document.getElementById('btnAuthSubmit') as HTMLButtonElement | null;

  const identifier = emailInput?.value.trim() || '';
  const password = passInput?.value || '';
  const firstName = firstInput?.value.trim() || '';
  const lastName = lastInput?.value.trim() || '';
  const fullName = `${firstName} ${lastName}`.trim();
  const username = userInput?.value.trim() || '';
  const passwordConfirm = passConfirmInput?.value || '';

  const showError = (msg: string, el?: HTMLElement | null): void => {
    if (errorEl) errorEl.textContent = msg;
    el?.focus();
  };

  if (authMode === 'signin' && signinStep === 'identifier') {
    if (!identifier) return showError('Lütfen kullanıcı adını gir.', emailInput);
    const inlineGo = document.getElementById('btnAuthContinueInline') as HTMLButtonElement | null;
    isSubmitting = true;
    setBusyOverlay(true, 'Kontrol ediliyor…');
    if (inlineGo) inlineGo.disabled = true;
    if (errorEl) errorEl.textContent = '';
    try {
      const orgCheck = await checkOrgTeacherCode(identifier);
      if (!isStudyGeneration(generation)) return;
      if (orgCheck.isOrgCode) {
        setPendingOrgTeacher({ code: identifier.toLowerCase(), orgName: orgCheck.orgName || identifier.toUpperCase() });
        signinStep = 'password';
        setAuthMode('signin', true);
        return;
      }
      const status = await checkIdentifierExists(identifier);
      if (!isStudyGeneration(generation)) return;
      if (status === 'exists' || status === 'error') {
        signinStep = 'password';
        setAuthMode('signin', true);
      } else {
        const prompt = document.getElementById('authNotFoundPrompt');
        if (prompt) prompt.hidden = false;
      }
    } finally {
      isSubmitting = false;
      setBusyOverlay(false);
      if (inlineGo) inlineGo.disabled = false;
    }
    return;
  }

  if (authMode === 'signup') {
    if (firstName.length < 2) return showError('Lütfen adını yaz.', firstInput);
    if (lastName.length < 2) return showError('Lütfen soyadını yaz.', lastInput);
    if (!username) return showError('Lütfen bir kullanıcı adı belirleyin.', userInput);
    const cleanUser = username.toLowerCase();
    if (!STRICT_USERNAME_RE.test(cleanUser)) {
      return showError('Kullanıcı adı 3–24 karakter, sadece İngilizce harf ve rakam olmalı (boşluk/özel karakter yok).', userInput);
    }
    if (!password || password.length < 6) return showError('Şifreniz en az 6 karakter olmalıdır.', passInput);
    if (password !== passwordConfirm) return showError('Girdiğiniz şifreler eşleşmiyor. Lütfen tekrar kontrol edin.', passConfirmInput);

    if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Kontrol ediliyor...'; }
    const isAvail = await checkUsernameAvailable(cleanUser);
    if (!isStudyGeneration(generation)) { if (submitBtn) submitBtn.disabled = false; return; }
    if (!isAvail) {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Kayıt Ol →'; }
      return showError('Bu kullanıcı adı zaten alınmış. Lütfen başka bir kullanıcı adı seçin.', userInput);
    }
  } else if (!identifier || !password) {
    return showError('Lütfen şifreni gir.', passInput);
  }

  isSubmitting = true;
  setBusyOverlay(true, authMode === 'signup' ? 'Hesap oluşturuluyor…' : 'Giriş yapılıyor…');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'İşleniyor...';
  }
  if (errorEl) errorEl.textContent = '';

  try {
    if (authMode === 'signin' && getPendingOrgTeacher()) {
      const nameInput = document.getElementById('authOrgTeacherNameInput') as HTMLInputElement | null;
      const orgRes = await completeOrgTeacherSignin(password, nameInput?.value.trim() || '', async (session) => {
        saveActiveSession(session, true);
        if (session.user.displayName) writeString(StorageKeys.USER_NAME, session.user.displayName);
        if (passInput) passInput.value = '';
        hideAuthModal(); updateAuthUiState();
        await syncCloudProgress().then(reconcileRequiredSetup);
      });
      if (orgRes.error && errorEl) errorEl.textContent = orgRes.error;
      return;
    }
    const isSignupFlow = authMode === 'signup';
    const cleanUser = username.toLowerCase();
    const signupEmail = `${cleanUser}@users.cenks.hiyel.studio`;
    const combinedDisplay = formatUserIdentity(fullName, cleanUser);
    const res = authMode === 'signin'
      ? await signInWithEmail(identifier, password)
      : await signUpWithEmail(signupEmail, password, cleanUser, combinedDisplay);

    if (!isStudyGeneration(generation)) return;
    if (res.error) {
      if (errorEl) errorEl.textContent = res.error;
      return;
    }

    if (!res.data) {
      if (isSignupFlow) {
        setAuthMode('signin');
        if (noticeEl) noticeEl.textContent = 'Kaydınız oluşturuldu! Kullanıcı adınız ve şifrenizle giriş yapabilirsiniz.';
      } else if (errorEl) {
        errorEl.textContent = 'Giriş yapılamadı. Lütfen bilgilerinizi kontrol edin.';
      }
      return;
    }

    saveActiveSession(res.data, true);
    const chosenName = res.data.user.username || res.data.user.displayName || (!identifier.includes('@') ? identifier : '');
    if (chosenName) {
      writeString(StorageKeys.USER_NAME, chosenName);
    }
    if (passInput) passInput.value = '';
    if (passConfirmInput) passConfirmInput.value = '';
    hideAuthModal();
    updateAuthUiState();
    requireResponsibleCourses();
    const activeGeneration = state.studyGeneration;
    await syncCloudProgress().then(reconcileRequiredSetup);
    if (!isStudyGeneration(activeGeneration)) return;
    reconcileRequiredSetup();
  } finally {
    isSubmitting = false;
    setBusyOverlay(false);
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = authMode === 'signin' ? 'Giriş Yap →' : 'Kayıt Ol →';
    }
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
