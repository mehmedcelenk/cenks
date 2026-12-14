import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { updateActiveAccountCredentials } from '../../data/account-update.ts';
import { validateNamePartInput, validatePasswordInput, validateUsernameInput } from '../../data/auth-errors.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { ensureFreshSession, saveActiveSession } from './cloud-sync.ts';
import {
  clearPendingOnboardingCreds,
  getPendingOnboardingCreds,
  updatePendingOnboardingCreds,
} from './qr-auto-signup.ts';

export type OnboardingStep = 'none' | 'id' | 'password' | 'fullname';

let step: OnboardingStep = 'none';
let errorText = '';
let busy = false;

export function getOnboardingStep(): OnboardingStep {
  return step;
}

export function startOnboardingIfPending(): boolean {
  if (!getPendingOnboardingCreds()) return false;
  step = 'id';
  errorText = '';
  return true;
}

export function resetOnboarding(): void {
  step = 'none';
  errorText = '';
  busy = false;
}

export function renderOnboardingStepHtml(): string {
  const creds = getPendingOnboardingCreds();
  if (!creds || step === 'none') return '';
  const disabled = busy ? 'disabled' : '';
  const errHtml = errorText ? `<p class="ps-inline-error" role="alert">${escapeHtml(errorText)}</p>` : '';

  if (step === 'id') {
    return `<div class="ps-container">
      <header class="ps-topbar"><h1 class="ps-title">Kullanıcı Adın (ID)</h1></header>
      <div class="ps-section">
        <p class="ps-lead">Sana otomatik bir kullanıcı adı verdik. İstersen şimdi değiştir, istersen devam et.</p>
        <div class="setup-cred-box">
          <div class="setup-cred-pill">Mevcut ID: <strong>@${escapeHtml(creds.username)}</strong></div>
          <input id="setupOnboardUsername" class="ps-inline-input ${errorText ? 'is-invalid' : ''}" type="text" maxlength="24" value="${escapeHtml(creds.username)}" placeholder="Yeni kullanıcı adı (a-z, 0-9)" aria-label="Kullanıcı adı" ${disabled}>
          ${errHtml}
        </div>
      </div>
      <footer class="ps-footer">
        <button type="button" class="rp-clear-btn" data-action="setup-onboard-skip" ${disabled}>Bu kalsın</button>
        <button type="button" class="rp-save-btn" data-action="setup-onboard-next" ${disabled}>Kaydet ve Devam</button>
      </footer>
    </div>`;
  }

  if (step === 'password') {
    return `<div class="ps-container">
      <header class="ps-topbar"><h1 class="ps-title">Şifreni Belirle</h1></header>
      <div class="ps-section">
        <p class="ps-lead">Otomatik şifren hazır. İstersen kendi şifreni yaz, istersen bu şifreyle devam et.</p>
        <div class="setup-cred-box">
          <div class="setup-cred-pill">Otomatik Şifren: <strong>${escapeHtml(creds.password)}</strong></div>
          <input id="setupOnboardPassword" class="ps-inline-input ${errorText ? 'is-invalid' : ''}" type="password" autocomplete="new-password" placeholder="Yeni şifre (en az 6 karakter)" aria-label="Yeni şifre" ${disabled}>
          ${errHtml}
        </div>
      </div>
      <footer class="ps-footer">
        <button type="button" class="rp-clear-btn" data-action="setup-onboard-skip" ${disabled}>Bu kalsın</button>
        <button type="button" class="rp-save-btn" data-action="setup-onboard-next" ${disabled}>Kaydet ve Devam</button>
      </footer>
    </div>`;
  }

  return `<div class="ps-container">
    <header class="ps-topbar"><h1 class="ps-title">Adın ve Soyadın</h1></header>
    <div class="ps-section">
      <p class="ps-lead">Sınıfta hocanın seni tanıyabilmesi için adını ve soyadını yaz.</p>
      <div class="setup-cred-box">
        <input id="setupOnboardFirstName" class="ps-inline-input ${errorText ? 'is-invalid' : ''}" type="text" maxlength="30" placeholder="Ad" aria-label="Ad" ${disabled}>
        <input id="setupOnboardLastName" class="ps-inline-input ${errorText ? 'is-invalid' : ''}" type="text" maxlength="30" placeholder="Soyad" aria-label="Soyad" ${disabled}>
        ${errHtml}
      </div>
    </div>
    <footer class="ps-footer">
      <button type="button" class="rp-clear-btn" data-action="setup-onboard-skip" ${disabled}>Sonra Ekle</button>
      <button type="button" class="rp-save-btn" data-action="setup-onboard-next" ${disabled}>Tamamla</button>
    </footer>
  </div>`;
}

export async function advanceOnboarding(skip: boolean, onRender: () => void, onDone: () => void): Promise<void> {
  if (busy) return;
  const creds = getPendingOnboardingCreds();
  if (!creds || step === 'none') { onDone(); return; }
  errorText = '';

  const moveNext = (): void => {
    if (step === 'id') { step = 'password'; onRender(); return; }
    if (step === 'password') { step = 'fullname'; onRender(); return; }
    clearPendingOnboardingCreds();
    step = 'none';
    onDone();
  };

  if (skip) { moveNext(); return; }

  const session = await ensureFreshSession();
  if (!session) { errorText = 'Oturum doğrulanamadı.'; onRender(); return; }

  const payload: { newUsername?: string; newPassword?: string; newFullName?: string } = {};
  if (step === 'id') {
    const val = (document.getElementById('setupOnboardUsername') as HTMLInputElement | null)?.value || '';
    if (val.trim().toLowerCase() === creds.username) { moveNext(); return; }
    const v = validateUsernameInput(val);
    if (!v.valid) { errorText = v.message; onRender(); return; }
    payload.newUsername = val.trim().toLowerCase();
  } else if (step === 'password') {
    const val = (document.getElementById('setupOnboardPassword') as HTMLInputElement | null)?.value || '';
    if (!val) { moveNext(); return; }
    const v = validatePasswordInput(val);
    if (!v.valid) { errorText = v.message; onRender(); return; }
    payload.newPassword = val;
  } else {
    const first = (document.getElementById('setupOnboardFirstName') as HTMLInputElement | null)?.value || '';
    const last = (document.getElementById('setupOnboardLastName') as HTMLInputElement | null)?.value || '';
    const fRes = validateNamePartInput(first, 'Ad');
    if (!fRes.valid) { errorText = fRes.message; onRender(); return; }
    const lRes = validateNamePartInput(last, 'Soyad');
    if (!lRes.valid) { errorText = lRes.message; onRender(); return; }
    payload.newFullName = `${first.trim()} ${last.trim()}`;
  }

  busy = true;
  setBusyOverlay(true, 'Kaydediliyor…');
  onRender();
  try {
    const res = await updateActiveAccountCredentials(session, payload);
    if (!res.ok) { errorText = res.error || 'Kaydedilemedi.'; return; }
    if (res.username) updatePendingOnboardingCreds({ username: res.username });
    if (payload.newPassword) updatePendingOnboardingCreds({ password: payload.newPassword });
    const nextUser = {
      ...session.user,
      username: res.username ?? session.user.username,
      displayName: res.displayName ?? session.user.displayName,
    };
    saveActiveSession({ ...session, user: nextUser });
    writeString(StorageKeys.USER_NAME, nextUser.displayName || nextUser.username || '');
    document.dispatchEvent?.(new CustomEvent('auth:profile-updated'));
    moveNext();
  } finally {
    busy = false;
    setBusyOverlay(false);
    onRender();
  }
}
