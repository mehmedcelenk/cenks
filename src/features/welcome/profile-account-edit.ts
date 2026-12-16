import { registerActions } from '../../app/actions.ts';
import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { onStateChange } from '../../app/state.ts';
import { updateActiveAccountCredentials } from '../../data/account-update.ts';
import { validatePasswordInput, validateUsernameInput } from '../../data/auth-errors.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import { ensureFreshSession } from './cloud-sync.ts';
import { applyUpdatedUserProfile } from './study-session.ts';
import { getActiveSession, isGuest } from './study-session.ts';

export type ProfileAccountField = 'none' | 'name' | 'firstName' | 'lastName' | 'username' | 'password';

let activeField: ProfileAccountField = 'none';
let statusMsg = '';
let errorMsg = '';
let busy = false;
let rerenderCb: (() => void) | null = null;

export function getActiveProfileAccountField(): ProfileAccountField {
  return activeField;
}

export function resetProfileAccountEdit(): void {
  activeField = 'none';
  errorMsg = '';
  statusMsg = '';
}

export function isProfileAccountBusy(): boolean {
  return busy;
}

export function getProfileAccountFeedbackHtml(): string {
  const errHtml = errorMsg ? `<p class="ps-inline-error" role="alert">${escapeHtml(errorMsg)}</p>` : '';
  const okHtml = statusMsg ? `<p class="ps-inline-ok" role="status">${escapeHtml(statusMsg)}</p>` : '';
  return `${errHtml}${okHtml}`;
}

function focusInlineInput(id: string): void {
  if (typeof document === 'undefined') return;
  queueMicrotask(() => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (!input) return;
    input.focus();
    const len = input.value.length;
    input.setSelectionRange?.(len, len);
    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); void handleSaveAccountEdit(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); resetProfileAccountEdit(); rerenderCb?.(); }
    }, { once: false });
  });
}

export function renderAccountInlineEditorHtml(): string {
  if (activeField !== 'password') return '';
  const session = getActiveSession();
  if (!session) return '';
  const disabled = busy ? 'disabled' : '';
  const feedback = getProfileAccountFeedbackHtml();
  return `<div class="ps-inline-edit-box">
    <input id="psEditPassword" class="ps-inline-input" type="password" autocomplete="new-password" placeholder="Yeni şifre (en az 6 karakter)" aria-label="Yeni şifre" ${disabled}>
    <input id="psEditPasswordConfirm" class="ps-inline-input" type="password" autocomplete="new-password" placeholder="Yeni şifre tekrarı" aria-label="Yeni şifre tekrarı" ${disabled}>
    ${feedback}
    <div class="ps-inline-actions">
      <button type="button" class="ps-inline-cancel" data-action="profile-cancel-account-edit" ${disabled}>Vazgeç</button>
      <button type="button" class="ps-inline-save" data-action="profile-save-account-edit" ${disabled}>Kaydet</button>
    </div>
  </div>`;
}

async function handleSaveAccountEdit(): Promise<void> {
  if (busy) return;
  const session = await ensureFreshSession();
  if (!session) {
    errorMsg = 'Oturumun sona erdi, lütfen yeniden giriş yap.';
    rerenderCb?.();
    return;
  }
  errorMsg = '';
  statusMsg = '';

  const payload: { newFullName?: string; newUsername?: string; newPassword?: string } = {};
  if (activeField === 'firstName' || activeField === 'lastName' || activeField === 'name') {
    const current = extractEditableFullName(session.user.displayName, session.user.username);
    const parts = current ? current.split(/\s+/) : [];
    const curLast = parts.length > 1 ? parts[parts.length - 1] : '';
    const curFirst = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] || '');
    const first = activeField === 'lastName' ? curFirst : ((document.getElementById('psEditFirstName') as HTMLInputElement | null)?.value.trim() || '');
    const last = activeField === 'firstName' ? curLast : ((document.getElementById('psEditLastName') as HTMLInputElement | null)?.value.trim() || '');
    const val = [first, last].filter(Boolean).join(' ').trim();
    if (val.length < 2) { errorMsg = 'Geçerli bir ad soyad gir.'; rerenderCb?.(); return; }
    payload.newFullName = val;
  } else if (activeField === 'username') {
    const val = (document.getElementById('psEditUsername') as HTMLInputElement | null)?.value || '';
    const v = validateUsernameInput(val);
    if (!v.valid) { errorMsg = v.message; rerenderCb?.(); return; }
    payload.newUsername = val.trim().toLowerCase();
  } else if (activeField === 'password') {
    const p1 = (document.getElementById('psEditPassword') as HTMLInputElement | null)?.value || '';
    const p2 = (document.getElementById('psEditPasswordConfirm') as HTMLInputElement | null)?.value || '';
    const v = validatePasswordInput(p1);
    if (!v.valid) { errorMsg = v.message; rerenderCb?.(); return; }
    if (p1 !== p2) { errorMsg = 'Girdiğin şifreler eşleşmiyor.'; rerenderCb?.(); return; }
    payload.newPassword = p1;
  } else {
    return;
  }

  busy = true;
  setBusyOverlay(true, 'Kaydediliyor…');
  rerenderCb?.();
  try {
    const res = await updateActiveAccountCredentials(session, payload);
    if (!res.ok) {
      errorMsg = res.error || 'Güncellenemedi.';
      return;
    }
    applyUpdatedUserProfile(session, res);
    document.dispatchEvent?.(new CustomEvent('online-room:opened'));
    activeField = 'none';
    statusMsg = '';
  } finally {
    busy = false;
    setBusyOverlay(false);
    rerenderCb?.();
  }
}

export function initProfileAccountEdit(rerender: () => void): void {
  rerenderCb = rerender;
  onStateChange('study:changed', () => {
    resetProfileAccountEdit();
  });
  registerActions({
    'profile-edit-account': (el) => {
      const f = el.dataset.field as ProfileAccountField | undefined;
      if (f === 'firstName' || f === 'lastName' || f === 'name' || f === 'username' || f === 'password') {
        activeField = activeField === f ? 'none' : f;
        errorMsg = '';
        statusMsg = '';
        rerender();
        if (activeField === 'firstName' || activeField === 'name') focusInlineInput('psEditFirstName');
        else if (activeField === 'lastName') focusInlineInput('psEditLastName');
        else if (activeField === 'username') focusInlineInput('psEditUsername');
        else if (activeField === 'password') focusInlineInput('psEditPassword');
      }
    },
    'profile-cancel-account-edit': () => {
      resetProfileAccountEdit();
      rerender();
    },
    'profile-save-account-edit': () => { void handleSaveAccountEdit(); },
  });
}
