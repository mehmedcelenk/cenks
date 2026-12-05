import { STRICT_USERNAME_RE } from '../../shared/user-identity.ts';

export type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';
export type SigninStep = 'identifier' | 'password';

export function syncSignupProgress(): void {
  if (typeof document === 'undefined') return;
  const first = (document.getElementById('authFirstNameInput') as HTMLInputElement | null)?.value.trim() || '';
  const last = (document.getElementById('authLastNameInput') as HTMLInputElement | null)?.value.trim() || '';
  const user = (document.getElementById('authUsernameInput') as HTMLInputElement | null)?.value.trim().toLowerCase() || '';
  const pass = (document.getElementById('authPasswordInput') as HTMLInputElement | null)?.value || '';
  const confirm = (document.getElementById('authPasswordConfirmInput') as HTMLInputElement | null)?.value || '';

  const userReady = STRICT_USERNAME_RE.test(user);
  const nameReady = userReady && first.length >= 2 && last.length >= 2;
  const passReady = nameReady && pass.length >= 6;
  const allReady = passReady && confirm === pass;

  const nameRow = document.getElementById('authNameRow');
  const passEl = document.getElementById('authPasswordInput');
  const confirmEl = document.getElementById('authPasswordConfirmInput');
  const submitEl = document.getElementById('btnAuthSubmit');
  if (nameRow) nameRow.hidden = !userReady;
  if (passEl) passEl.hidden = !nameReady;
  if (confirmEl) confirmEl.hidden = !passReady;
  if (submitEl) submitEl.hidden = !allReady;
}

export function bindSignupProgressiveInputs(): void {
  if (typeof document === 'undefined') return;
  ['authFirstNameInput', 'authLastNameInput', 'authUsernameInput', 'authPasswordInput', 'authPasswordConfirmInput'].forEach(id => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (!el || !el.dataset || el.dataset.progBound === '1') return;
    el.dataset.progBound = '1';
    el.addEventListener('input', () => syncSignupProgress());
  });
}

export function applyAuthModeUi(mode: AuthMode, signinStep: SigninStep): void {
  if (typeof document === 'undefined') return;

  const isSign = mode === 'signin';
  const isIdStep = isSign && signinStep === 'identifier';
  const isPassStep = isSign && signinStep === 'password';
  const isSignup = mode === 'signup';
  const setHidden = (id: string, hidden: boolean) => {
    const el = document.getElementById(id);
    if (el) el.hidden = hidden;
  };

  setHidden('authHeadRow', isIdStep);
  setHidden('authNameRow', !isSignup);
  setHidden('authUsernameInput', !isSignup);
  setHidden('authIdWrap', mode === 'reset' || isSignup);
  setHidden('authNotFoundPrompt', true);
  setHidden('btnForgotPassword', true);
  setHidden('btnAuthBackToSignin', isIdStep);
  setHidden('authNoAccountHint', !isIdStep);
  setHidden('authRecoveryTitle', mode !== 'reset');

  const emailInput = document.getElementById('authEmailInput') as HTMLInputElement | null;
  const inlineGo = document.getElementById('btnAuthContinueInline');
  const passInput = document.getElementById('authPasswordInput') as HTMLInputElement | null;
  const passConfirmInput = document.getElementById('authPasswordConfirmInput') as HTMLInputElement | null;
  const submitBtn = document.getElementById('btnAuthSubmit');
  const noticeEl = document.getElementById('authNoticeText');
  const errorEl = document.getElementById('authDialogError');

  if (errorEl) errorEl.textContent = '';
  noticeEl?.classList?.remove('is-success');
  if (inlineGo) inlineGo.hidden = !isIdStep || !(emailInput?.value.trim());
  if (passConfirmInput) {
    passConfirmInput.hidden = !isSignup && mode !== 'reset';
    passConfirmInput.placeholder = mode === 'reset' ? 'Yeni şifrenizi tekrar girin' : 'Şifrenizi Tekrar Girin';
  }
  if (emailInput) {
    emailInput.hidden = mode === 'reset' || isSignup;
    emailInput.placeholder = mode === 'forgot' ? 'Kayıtlı e-posta adresiniz' : 'Kullanıcı adı';
  }
  if (passInput) {
    passInput.hidden = mode === 'forgot' || isIdStep;
    passInput.placeholder = mode === 'reset' ? 'Yeni şifreniz (en az 6 karakter)' : isSign ? 'Şifreniz' : 'Şifreniz (en az 6 karakter)';
    passInput.autocomplete = mode === 'reset' || isSignup ? 'new-password' : 'current-password';
  }
  if (submitBtn) {
    submitBtn.hidden = isIdStep;
    submitBtn.textContent = mode === 'forgot' ? 'Sıfırlama Bağlantısı Gönder →'
      : mode === 'reset' ? 'Şifreyi Güncelle →'
        : isSignup ? 'Kayıt Ol →' : 'Giriş Yap →';
  }
  if (noticeEl) {
    noticeEl.textContent = isPassStep ? 'Şifreni girerek giriş yap.'
      : isSign ? ''
        : isSignup ? 'Bilgilerini doldurup hesabını oluştur.'
          : mode === 'forgot' ? 'Şifre sıfırlama bağlantısı için e-posta adresinizi girin.' : 'Yeni şifrenizi belirleyin.';
  }
  if (isSignup) {
    bindSignupProgressiveInputs();
    syncSignupProgress();
  }
  const focusTarget = isSignup
    ? ((document.getElementById('authUsernameInput') as HTMLInputElement | null)?.value.trim()
      ? document.getElementById('authFirstNameInput')
      : document.getElementById('authUsernameInput'))
    : (isPassStep || mode === 'reset') ? passInput : emailInput;
  focusTarget?.focus();
}
