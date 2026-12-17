import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { state } from '../../app/state.ts';
import { writeString } from '../../app/storage.ts';
import { checkIdentifierExists, checkUsernameAvailable, signInWithEmail, signUpWithEmail } from '../../data/supabase-auth.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { formatUserIdentity, STRICT_USERNAME_RE } from '../../shared/user-identity.ts';
import type { AuthMode, SigninStep } from './auth-modal-ui.ts';
import { submitAccountUpdate } from './auth-modal-ui.ts';
import { submitRecovery } from './auth-recovery.ts';
import { getActiveSession, saveActiveSession, syncCloudProgress } from './cloud-sync.ts';
import { checkOrgTeacherCode, completeOrgTeacherSignin, getPendingOrgTeacher, setPendingOrgTeacher } from './org-teacher-login.ts';
import { reconcileRequiredSetup, finishCourseSetup } from './profile-screen.ts';
import { isStudyGeneration } from './study-session.ts';

export interface AuthSubmitContext {
  getAuthMode: () => AuthMode;
  getSigninStep: () => SigninStep;
  setSigninStep: (step: SigninStep) => void;
  setAuthMode: (mode: AuthMode, keepStep?: boolean) => void;
  hideAuthModal: () => void;
  updateAuthUiState: () => void;
}

interface AuthFormFields {
  emailInput: HTMLInputElement | null;
  passInput: HTMLInputElement | null;
  firstInput: HTMLInputElement | null;
  lastInput: HTMLInputElement | null;
  userInput: HTMLInputElement | null;
  passConfirmInput: HTMLInputElement | null;
  errorEl: HTMLElement | null;
  noticeEl: HTMLElement | null;
  submitBtn: HTMLButtonElement | null;
  identifier: string;
  password: string;
  firstName: string;
  lastName: string;
  fullName: string;
  username: string;
  passwordConfirm: string;
}

function readAuthFormFields(): AuthFormFields {
  const emailInput = document.getElementById('authEmailInput') as HTMLInputElement | null;
  const passInput = document.getElementById('authPasswordInput') as HTMLInputElement | null;
  const firstInput = document.getElementById('authFirstNameInput') as HTMLInputElement | null;
  const lastInput = document.getElementById('authLastNameInput') as HTMLInputElement | null;
  const userInput = document.getElementById('authUsernameInput') as HTMLInputElement | null;
  const passConfirmInput = document.getElementById('authPasswordConfirmInput') as HTMLInputElement | null;
  const firstName = firstInput?.value.trim() || '';
  const lastName = lastInput?.value.trim() || '';
  return {
    emailInput,
    passInput,
    firstInput,
    lastInput,
    userInput,
    passConfirmInput,
    errorEl: document.getElementById('authDialogError'),
    noticeEl: document.getElementById('authNoticeText'),
    submitBtn: document.getElementById('btnAuthSubmit') as HTMLButtonElement | null,
    identifier: emailInput?.value.trim() || '',
    password: passInput?.value || '',
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`.trim(),
    username: userInput?.value.trim() || '',
    passwordConfirm: passConfirmInput?.value || '',
  };
}

function showFormError(errorEl: HTMLElement | null, msg: string, el?: HTMLElement | null): void {
  if (errorEl) errorEl.textContent = msg;
  el?.focus();
}

async function submitIdentifierStep(
  fields: AuthFormFields,
  generation: number,
  ctx: AuthSubmitContext,
): Promise<void> {
  if (!fields.identifier) {
    showFormError(fields.errorEl, 'Lütfen kullanıcı adını gir.', fields.emailInput);
    return;
  }
  const inlineGo = document.getElementById('btnAuthContinueInline') as HTMLButtonElement | null;
  setBusyOverlay(true, 'Kontrol ediliyor…');
  if (inlineGo) inlineGo.disabled = true;
  if (fields.errorEl) fields.errorEl.textContent = '';
  try {
    const orgCheck = await checkOrgTeacherCode(fields.identifier);
    if (!isStudyGeneration(generation)) return;
    if (orgCheck.isOrgCode) {
      setPendingOrgTeacher({ code: fields.identifier.toLowerCase(), orgName: orgCheck.orgName || fields.identifier.toUpperCase() });
      ctx.setSigninStep('password');
      ctx.setAuthMode('signin', true);
      return;
    }
    const status = await checkIdentifierExists(fields.identifier);
    if (!isStudyGeneration(generation)) return;
    if (status === 'exists' || status === 'error') {
      ctx.setSigninStep('password');
      ctx.setAuthMode('signin', true);
    } else {
      const prompt = document.getElementById('authNotFoundPrompt');
      if (prompt) prompt.hidden = false;
    }
  } finally {
    setBusyOverlay(false);
    if (inlineGo) inlineGo.disabled = false;
  }
}

async function validateSignupFields(fields: AuthFormFields, generation: number): Promise<boolean> {
  if (fields.firstName.length < 2) { showFormError(fields.errorEl, 'Lütfen adını yaz.', fields.firstInput); return false; }
  if (fields.lastName.length < 2) { showFormError(fields.errorEl, 'Lütfen soyadını yaz.', fields.lastInput); return false; }
  if (!fields.username) { showFormError(fields.errorEl, 'Lütfen bir kullanıcı adı belirleyin.', fields.userInput); return false; }
  const cleanUser = fields.username.toLowerCase();
  if (!STRICT_USERNAME_RE.test(cleanUser)) {
    showFormError(fields.errorEl, 'Kullanıcı adı 3–24 karakter, sadece İngilizce harf ve rakam olmalı (boşluk/özel karakter yok).', fields.userInput);
    return false;
  }
  if (!fields.password || fields.password.length < 6) {
    showFormError(fields.errorEl, 'Şifreniz en az 6 karakter olmalıdır.', fields.passInput);
    return false;
  }
  if (fields.password !== fields.passwordConfirm) {
    showFormError(fields.errorEl, 'Girdiğiniz şifreler eşleşmiyor. Lütfen tekrar kontrol edin.', fields.passConfirmInput);
    return false;
  }
  if (fields.submitBtn) { fields.submitBtn.disabled = true; fields.submitBtn.textContent = 'Kontrol ediliyor...'; }
  const isAvailable = await checkUsernameAvailable(cleanUser);
  if (!isStudyGeneration(generation)) {
    if (fields.submitBtn) fields.submitBtn.disabled = false;
    return false;
  }
  if (!isAvailable) {
    if (fields.submitBtn) { fields.submitBtn.disabled = false; fields.submitBtn.textContent = 'Kayıt Ol →'; }
    const message = isAvailable === null
      ? 'Kullanıcı adı kontrol edilemedi. Lütfen tekrar dene.'
      : 'Bu kullanıcı adı zaten alınmış. Lütfen başka bir kullanıcı adı seçin.';
    showFormError(fields.errorEl, message, fields.userInput);
    return false;
  }
  return true;
}

async function finalizeAuthenticatedSession(
  session: Parameters<typeof saveActiveSession>[0],
  fields: AuthFormFields,
  ctx: AuthSubmitContext,
): Promise<void> {
  saveActiveSession(session, true);
  const chosenName = session?.user.username || session?.user.displayName || (!fields.identifier.includes('@') ? fields.identifier : '');
  if (chosenName) writeString(StorageKeys.USER_NAME, chosenName);
  if (fields.passInput) fields.passInput.value = '';
  if (fields.passConfirmInput) fields.passConfirmInput.value = '';
  ctx.hideAuthModal();
  ctx.updateAuthUiState();
  const activeGeneration = state.studyGeneration;
  await syncCloudProgress();
  if (!isStudyGeneration(activeGeneration)) return;
  finishCourseSetup();
}

async function submitOrgTeacherPassword(fields: AuthFormFields, ctx: AuthSubmitContext): Promise<void> {
  const nameInput = document.getElementById('authOrgTeacherNameInput') as HTMLInputElement | null;
  const orgRes = await completeOrgTeacherSignin(fields.password, nameInput?.value.trim() || '', async (session) => {
    saveActiveSession(session, true);
    if (session.user.displayName) writeString(StorageKeys.USER_NAME, session.user.displayName);
    if (fields.passInput) fields.passInput.value = '';
    ctx.hideAuthModal();
    ctx.updateAuthUiState();
    await syncCloudProgress().then(reconcileRequiredSetup);
  });
  if (orgRes.error && fields.errorEl) fields.errorEl.textContent = orgRes.error;
}

async function runModeHandler(mode: AuthMode, ctx: AuthSubmitContext): Promise<boolean> {
  if (mode === 'forgot' || mode === 'reset') {
    setBusyOverlay(true, 'İşleniyor…');
    try { await submitRecovery(mode, () => ctx.setAuthMode('signin')); } finally { setBusyOverlay(false); }
    return true;
  }
  if (mode === 'update') {
    setBusyOverlay(true, 'Güncelleniyor…');
    try { await submitAccountUpdate(() => ctx.setAuthMode('signin')); } finally { setBusyOverlay(false); }
    return true;
  }
  return false;
}

export async function executeAuthSubmission(ctx: AuthSubmitContext): Promise<void> {
  const mode = ctx.getAuthMode();
  if (await runModeHandler(mode, ctx)) return;

  getActiveSession();
  const generation = state.studyGeneration;
  const fields = readAuthFormFields();

  if (mode === 'signin' && ctx.getSigninStep() === 'identifier') {
    await submitIdentifierStep(fields, generation, ctx);
    return;
  }

  if (mode === 'signup') {
    if (!(await validateSignupFields(fields, generation))) return;
  } else if (!fields.identifier || !fields.password) {
    showFormError(fields.errorEl, 'Lütfen şifreni gir.', fields.passInput);
    return;
  }

  setBusyOverlay(true, mode === 'signup' ? 'Hesap oluşturuluyor…' : 'Giriş yapılıyor…');
  if (fields.submitBtn) { fields.submitBtn.disabled = true; fields.submitBtn.textContent = 'İşleniyor...'; }
  if (fields.errorEl) fields.errorEl.textContent = '';

  try {
    if (mode === 'signin' && getPendingOrgTeacher()) {
      await submitOrgTeacherPassword(fields, ctx);
      return;
    }
    const cleanUser = fields.username.toLowerCase();
    const signupEmail = `${cleanUser}@users.cenks.hiyel.studio`;
    const res = mode === 'signin'
      ? await signInWithEmail(fields.identifier, fields.password)
      : await signUpWithEmail(signupEmail, fields.password, cleanUser, formatUserIdentity(fields.fullName, cleanUser));

    if (!isStudyGeneration(generation)) return;
    if (res.error) { if (fields.errorEl) fields.errorEl.textContent = res.error; return; }
    if (!res.data) {
      if (mode === 'signup') {
        ctx.setAuthMode('signin');
        if (fields.noticeEl) fields.noticeEl.textContent = 'Kaydınız oluşturuldu! Kullanıcı adınız ve şifrenizle giriş yapabilirsiniz.';
      } else if (fields.errorEl) {
        fields.errorEl.textContent = 'Giriş yapılamadı. Lütfen bilgilerinizi kontrol edin.';
      }
      return;
    }
    await finalizeAuthenticatedSession(res.data, fields, ctx);
  } finally {
    setBusyOverlay(false);
    if (fields.submitBtn) {
      fields.submitBtn.disabled = false;
      fields.submitBtn.textContent = ctx.getAuthMode() === 'signin' ? 'Giriş Yap →' : 'Kayıt Ol →';
    }
  }
}
