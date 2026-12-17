import {
  validateNamePartInput,
  validatePasswordConfirmInput,
  validatePasswordInput,
  validateUsernameInput,
} from '../../data/auth-errors.ts';
import { updateAccountCredentials } from '../../data/account-update.ts';

export async function submitAccountUpdate(onSuccess: () => void): Promise<void> {
  const errEl = document.getElementById('authDialogError');
  const noticeEl = document.getElementById('authNoticeText');
  const btn = document.getElementById('btnAuthSubmit') as HTMLButtonElement | null;
  const val = (id: string) => (document.getElementById(id) as HTMLInputElement | null)?.value || '';
  if (btn) { btn.disabled = true; btn.textContent = 'Güncelleniyor...'; }
  if (errEl) errEl.textContent = '';
  try {
    const res = await updateAccountCredentials({
      currentIdentifier: val('authEmailInput'),
      currentPassword: val('authPasswordInput'),
      newFullName: val('authUpdateFullNameInput') || undefined,
      newUsername: val('authUpdateUsernameInput') || undefined,
      newPassword: val('authUpdatePasswordInput') || undefined,
    });
    if (!res.ok) { if (errEl) errEl.textContent = res.error || 'Güncellenemedi.'; return; }
    ['authPasswordInput', 'authUpdateFullNameInput', 'authUpdateUsernameInput', 'authUpdatePasswordInput'].forEach(id => {
      const inp = document.getElementById(id) as HTMLInputElement | null;
      if (inp) inp.value = '';
    });
    onSuccess();
    const head = document.getElementById('authHeadRow');
    if (head) head.hidden = false;
    if (noticeEl) { noticeEl.textContent = 'Hesap bilgileriniz güncellendi.'; noticeEl.classList.add('is-success'); }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Güncelle →'; }
  }
}

export type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset' | 'update';
export type SigninStep = 'identifier' | 'password';

function setFieldInvalid(el: HTMLInputElement | null, invalid: boolean): void {
  if (!el) return;
  el.classList?.toggle?.('is-invalid', invalid);
  el.setAttribute?.('aria-invalid', String(invalid));
}

export function clearAuthInvalidStates(): void {
  if (typeof document === 'undefined') return;
  ['authEmailInput', 'authFirstNameInput', 'authLastNameInput', 'authUsernameInput', 'authPasswordInput', 'authPasswordConfirmInput'].forEach(id => {
    setFieldInvalid(document.getElementById(id) as HTMLInputElement | null, false);
  });
}

export function syncSignupProgress(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('welcomeAuthSection')?.dataset?.authMode !== 'signup') return;
  const userEl = document.getElementById('authUsernameInput') as HTMLInputElement | null;
  const firstEl = document.getElementById('authFirstNameInput') as HTMLInputElement | null;
  const lastEl = document.getElementById('authLastNameInput') as HTMLInputElement | null;
  const passEl = document.getElementById('authPasswordInput') as HTMLInputElement | null;
  const confirmEl = document.getElementById('authPasswordConfirmInput') as HTMLInputElement | null;
  const errorEl = document.getElementById('authDialogError');

  const userVal = userEl?.value || '';
  const firstVal = firstEl?.value || '';
  const lastVal = lastEl?.value || '';
  const passVal = passEl?.value || '';
  const confirmVal = confirmEl?.value || '';

  const uRes = validateUsernameInput(userVal);
  const fRes = validateNamePartInput(firstVal, 'Ad');
  const lRes = validateNamePartInput(lastVal, 'Soyad');
  const pRes = validatePasswordInput(passVal);
  const cRes = validatePasswordConfirmInput(passVal, confirmVal);

  setFieldInvalid(userEl, userVal.length > 0 && !uRes.valid);
  setFieldInvalid(firstEl, firstVal.length > 0 && !fRes.valid);
  setFieldInvalid(lastEl, lastVal.length > 0 && !lRes.valid);
  setFieldInvalid(passEl, passVal.length > 0 && !pRes.valid);
  setFieldInvalid(confirmEl, confirmVal.length > 0 && !cRes.valid);

  const firstError = (userVal.length > 0 && !uRes.valid) ? uRes.message
    : (firstVal.length > 0 && !fRes.valid) ? fRes.message
    : (lastVal.length > 0 && !lRes.valid) ? lRes.message
    : (passVal.length > 0 && !pRes.valid) ? pRes.message
    : (confirmVal.length > 0 && !cRes.valid) ? cRes.message
    : '';
  if (errorEl) errorEl.textContent = firstError;

  const userReady = uRes.valid;
  const nameReady = userReady && fRes.valid && lRes.valid;
  const passReady = nameReady && pRes.valid;
  const allReady = passReady && cRes.valid;

  const nameRow = document.getElementById('authNameRow');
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
  const section = document.getElementById('welcomeAuthSection');
  if (section?.dataset) section.dataset.authMode = mode;

  const isSign = mode === 'signin';
  const isIdStep = isSign && signinStep === 'identifier';
  const isPassStep = isSign && signinStep === 'password';
  const isSignup = mode === 'signup';
  const isUpdate = mode === 'update';
  const setHidden = (id: string, hidden: boolean) => {
    const el = document.getElementById(id);
    if (el) el.hidden = hidden;
  };

  setHidden('authHeadRow', isIdStep);
  setHidden('authNameRow', !isSignup);
  setHidden('authUsernameInput', !isSignup);
  setHidden('authIdWrap', mode === 'reset' || isSignup);
  setHidden('authUpdateFields', !isUpdate);
  setHidden('authNotFoundPrompt', true);
  setHidden('btnForgotPassword', !isPassStep);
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
  clearAuthInvalidStates();
  noticeEl?.classList?.remove('is-success');
  if (inlineGo) inlineGo.hidden = !isIdStep || !(emailInput?.value.trim());
  if (passConfirmInput) {
    passConfirmInput.hidden = !isSignup && mode !== 'reset';
    passConfirmInput.placeholder = mode === 'reset' ? 'Yeni şifrenizi tekrar girin' : 'Şifrenizi Tekrar Girin';
  }
  if (emailInput) {
    emailInput.hidden = mode === 'reset' || isSignup;
    emailInput.placeholder = mode === 'forgot' ? 'Kayıtlı e-posta adresiniz' : isUpdate ? 'Mevcut kullanıcı adı' : 'Kullanıcı adı';
  }
  if (passInput) {
    passInput.hidden = mode === 'forgot' || isIdStep;
    passInput.placeholder = mode === 'reset' ? 'Yeni şifreniz (en az 6 karakter)' : isUpdate ? 'Mevcut şifreniz' : isSign ? 'Şifreniz' : 'Şifreniz (en az 6 karakter)';
    passInput.autocomplete = mode === 'reset' || isSignup ? 'new-password' : 'current-password';
  }
  if (submitBtn) {
    submitBtn.hidden = isIdStep;
    submitBtn.textContent = mode === 'forgot' ? 'Sıfırlama Bağlantısı Gönder →'
      : mode === 'reset' ? 'Şifreyi Güncelle →'
        : isUpdate ? 'Güncelle →'
          : isSignup ? 'Kayıt Ol →' : 'Giriş Yap →';
  }
  if (noticeEl) {
    noticeEl.textContent = isPassStep ? 'Şifreni girerek giriş yap.'
      : isSign ? ''
        : isUpdate ? 'Hesap Güncelle'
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
