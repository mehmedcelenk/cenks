import { registerActions } from '../../app/actions.ts';
import { setBusyOverlay } from '../../app/busy-overlay.ts';
import { onStateChange } from '../../app/state.ts';
import { updateActiveAccountCredentials } from '../../data/account-update.ts';
import { validatePasswordInput, validateUsernameInput } from '../../data/auth-errors.ts';
import { fetchMyAvatar, saveMyAvatar } from '../../data/avatar.ts';
import { AVATAR_OPTIONS, renderAvatarSvg } from '../../shared/avatars.ts';
import { escapeHtml } from '../../shared/escape.ts';
import { extractEditableFullName } from '../../shared/user-identity.ts';
import { writeString } from '../../app/storage.ts';
import { StorageKeys } from '../../shared/storage-keys.ts';
import { ensureFreshSession, saveActiveSession } from './cloud-sync.ts';
import { getActiveSession, isGuest } from './study-session.ts';

export type ProfileAccountField = 'none' | 'name' | 'username' | 'password' | 'avatar';

let activeField: ProfileAccountField = 'none';
let cachedAvatarId: string | null = null;
let cachedAvatarUserId = '';
let statusMsg = '';
let errorMsg = '';
let busy = false;
let rerenderCb: (() => void) | null = null;

export function getActiveAvatarId(): string | null {
  const uid = getActiveSession()?.user.id || '';
  return uid && uid === cachedAvatarUserId ? cachedAvatarId : null;
}

export function getActiveProfileAccountField(): ProfileAccountField {
  return activeField;
}

export function resetProfileAccountEdit(): void {
  activeField = 'none';
  errorMsg = '';
  statusMsg = '';
}

export async function hydrateActiveAvatar(): Promise<void> {
  const session = getActiveSession();
  if (!session || isGuest()) {
    cachedAvatarId = null;
    cachedAvatarUserId = '';
    return;
  }
  if (cachedAvatarUserId === session.user.id && cachedAvatarId !== null) return;
  const id = await fetchMyAvatar(session);
  if (getActiveSession()?.user.id === session.user.id) {
    cachedAvatarUserId = session.user.id;
    cachedAvatarId = id;
    rerenderCb?.();
  }
}

export function renderAvatarPickerHtml(): string {
  if (activeField !== 'avatar') return '';
  const current = getActiveAvatarId();
  const tiles = AVATAR_OPTIONS.map(opt => {
    const selected = opt.id === current;
    return `<button type="button" class="ps-avatar-tile ${selected ? 'is-selected' : ''}" data-action="profile-select-avatar" data-avatar-id="${opt.id}" aria-pressed="${selected}" title="${escapeHtml(opt.label)}">
      ${renderAvatarSvg(opt.id, 42)}
      <span>${escapeHtml(opt.label)}</span>
    </button>`;
  }).join('');
  return `<div class="ps-avatar-picker" role="region" aria-label="Avatar seç">
    <div class="ps-avatar-picker-head">
      <strong>Simge Seç</strong>
      <button type="button" class="ps-link-btn" data-action="profile-cancel-account-edit">Kapat</button>
    </div>
    <div class="ps-avatar-grid">${tiles}</div>
  </div>`;
}

export function renderAccountInlineEditorHtml(): string {
  if (activeField === 'none' || activeField === 'avatar') return '';
  const session = getActiveSession();
  if (!session) return '';
  const disabled = busy ? 'disabled' : '';
  const errHtml = errorMsg ? `<p class="ps-inline-error" role="alert">${escapeHtml(errorMsg)}</p>` : '';
  const okHtml = statusMsg ? `<p class="ps-inline-ok" role="status">${escapeHtml(statusMsg)}</p>` : '';

  if (activeField === 'name') {
    const current = extractEditableFullName(session.user.displayName, session.user.username);
    const parts = current ? current.split(/\s+/) : [];
    const curLast = parts.length > 1 ? parts[parts.length - 1] : '';
    const curFirst = parts.length > 1 ? parts.slice(0, -1).join(' ') : (parts[0] || '');
    return `<div class="ps-inline-edit-box">
      <input id="psEditFirstName" class="ps-inline-input" type="text" maxlength="30" value="${escapeHtml(curFirst)}" placeholder="Ad" aria-label="Ad" ${disabled}>
      <input id="psEditLastName" class="ps-inline-input" type="text" maxlength="30" value="${escapeHtml(curLast)}" placeholder="Soyad" aria-label="Soyad" ${disabled}>
      ${errHtml}${okHtml}
      <div class="ps-inline-actions">
        <button type="button" class="ps-inline-cancel" data-action="profile-cancel-account-edit" ${disabled}>Vazgeç</button>
        <button type="button" class="ps-inline-save" data-action="profile-save-account-edit" ${disabled}>Kaydet</button>
      </div>
    </div>`;
  }
  if (activeField === 'username') {
    const current = session.user.username || '';
    return `<div class="ps-inline-edit-box">
      <input id="psEditUsername" class="ps-inline-input" type="text" maxlength="24" value="${escapeHtml(current)}" placeholder="Yeni kullanıcı adı (a-z, 0-9)" aria-label="Yeni kullanıcı adı" ${disabled}>
      ${errHtml}${okHtml}
      <div class="ps-inline-actions">
        <button type="button" class="ps-inline-cancel" data-action="profile-cancel-account-edit" ${disabled}>Vazgeç</button>
        <button type="button" class="ps-inline-save" data-action="profile-save-account-edit" ${disabled}>Kaydet</button>
      </div>
    </div>`;
  }
  return `<div class="ps-inline-edit-box">
    <input id="psEditPassword" class="ps-inline-input" type="password" autocomplete="new-password" placeholder="Yeni şifre (en az 6 karakter)" aria-label="Yeni şifre" ${disabled}>
    <input id="psEditPasswordConfirm" class="ps-inline-input" type="password" autocomplete="new-password" placeholder="Yeni şifre tekrarı" aria-label="Yeni şifre tekrarı" ${disabled}>
    ${errHtml}${okHtml}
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
  if (activeField === 'name') {
    const first = (document.getElementById('psEditFirstName') as HTMLInputElement | null)?.value.trim() || '';
    const last = (document.getElementById('psEditLastName') as HTMLInputElement | null)?.value.trim() || '';
    const val = [first, last].filter(Boolean).join(' ').trim();
    if (!first || !last) { errorMsg = 'Lütfen hem Ad hem Soyad gir.'; rerenderCb?.(); return; }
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
    const nextUser = {
      ...session.user,
      username: res.username ?? session.user.username,
      displayName: res.displayName ?? session.user.displayName,
    };
    saveActiveSession({ ...session, user: nextUser });
    writeString(StorageKeys.USER_NAME, nextUser.displayName || nextUser.username || '');
    document.dispatchEvent?.(new CustomEvent('auth:profile-updated'));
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
    void hydrateActiveAvatar();
  });
  registerActions({
    'profile-open-avatar-picker': () => {
      if (isGuest() || !getActiveSession()) return;
      activeField = activeField === 'avatar' ? 'none' : 'avatar';
      errorMsg = '';
      rerender();
    },
    'profile-select-avatar': async (el) => {
      const id = el.dataset.avatarId || '';
      const session = await ensureFreshSession();
      if (!session || !id) return;
      const res = await saveMyAvatar(session, id);
      if (res.ok) {
        cachedAvatarUserId = session.user.id;
        cachedAvatarId = res.avatarId;
        activeField = 'none';
        rerender();
      }
    },
    'profile-edit-account': (el) => {
      const f = el.dataset.field as ProfileAccountField | undefined;
      if (f === 'name' || f === 'username' || f === 'password') {
        activeField = activeField === f ? 'none' : f;
        errorMsg = '';
        statusMsg = '';
        rerender();
      }
    },
    'profile-cancel-account-edit': () => {
      resetProfileAccountEdit();
      rerender();
    },
    'profile-save-account-edit': () => { void handleSaveAccountEdit(); },
  });
  void hydrateActiveAvatar();
}
